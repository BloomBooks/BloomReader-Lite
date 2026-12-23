import { serialQueue } from "bloom-reader-shared/util/serialQueue";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Entry, ZipFile } from "yauzl";
import { closeZip, openZip, saveEntry, unzippedPath } from "./bookFiles";

type Open = {
    bookPath: string;
    folderPath: string;
    /** None once the zip is closed. */
    zip?: ZipFile;
    /** The book's files, by where each goes in the folder, in lower case, because Windows takes no notice of case. */
    entries: Map<string, Entry>;
    /** The files extracted so far, and those being extracted, by the same paths. */
    extracted: Map<string, Promise<void>>;
};

/** A path as Windows compares it. */
const pathKey = (filePath: string) => filePath.toLowerCase();

/**
 * The book that shows. Its zip stays open, and each of its files is extracted into the book's folder the first time that
 * a page asks for it, so that a large book opens at once. The app makes one, for the backend and the app's URL scheme.
 */
export function createOpenBook() {
    // Opening, closing and replacing a book run one after the other. Extracting a file does not wait for them.
    const oneAtATime = serialQueue();
    let current: Open | undefined;
    let extractionCount = 0;

    function extractFile(book: Open, key: string): Promise<void> {
        const { zip } = book;
        const entry = book.entries.get(key);
        const before = book.extracted.get(key);
        if (before || !zip || !entry) return before ?? Promise.resolve();
        const extraction = (async () => {
            const toPath = path.join(book.folderPath, unzippedPath(entry.fileName));
            // Beside the book's folder, so that no file that is only partly there has the name of one of the book's.
            const partialPath = `${book.folderPath}.partial-${++extractionCount}`;
            try {
                await fs.promises.mkdir(path.dirname(toPath), { recursive: true });
                await saveEntry(zip, entry, partialPath);
                await fs.promises.rename(partialPath, toPath);
            } catch (e) {
                // A later request tries again, as after the disk was full.
                book.extracted.delete(key);
                await fs.promises.rm(partialPath, { force: true });
                throw e;
            }
        })();
        book.extracted.set(key, extraction);
        return extraction;
    }

    /** Closes the book's zip, once no file is being extracted from it. */
    async function closeZipOf(book: Open): Promise<void> {
        const { zip } = book;
        book.zip = undefined;
        await Promise.allSettled(book.extracted.values());
        if (zip) await closeZip(zip);
    }

    return {
        /** Opens a book, whose files go into the folder, and gives their names. Both are file:// URLs. */
        open: (book: string, folder: string): Promise<string[]> =>
            oneAtATime(async () => {
                const folderPath = fileURLToPath(folder);
                await fs.promises.mkdir(folderPath, { recursive: true });
                const { zip, entries } = await openZip(book);
                current = {
                    bookPath: fileURLToPath(book),
                    folderPath,
                    zip,
                    entries: new Map(
                        [...entries].map(([name, entry]) => [pathKey(path.join(folderPath, unzippedPath(name))), entry])
                    ),
                    extracted: new Map(),
                };
                return [...entries.keys()];
            }),
        /** Closes the open book, if one is open. */
        close: (): Promise<void> =>
            oneAtATime(async () => {
                const book = current;
                current = undefined;
                if (book) await closeZipOf(book);
            }),
        /**
         * Runs `replace`, which puts another file in the place of a book's. Windows does not replace a file that is open.
         * So when the book is the open one, as when a new version of it arrives while the user reads it, the rest of its
         * files are extracted first and its zip is closed, and the user can go on reading.
         */
        whileClosed: <T>(book: string, replace: () => Promise<T>): Promise<T> =>
            oneAtATime(async () => {
                const open = current;
                if (open && pathKey(open.bookPath) === pathKey(fileURLToPath(book))) {
                    // One at a time, because a talking book has thousands of files. A damaged one is left out.
                    for (const key of open.entries.keys()) await extractFile(open, key).catch(() => {});
                    await closeZipOf(open);
                }
                return replace();
            }),
        /**
         * Extracts the file that goes at a path, unless it is there already. It does nothing for a path that is not one of
         * the open book's, and throws when the file is damaged.
         */
        extract: async (filePath: string): Promise<void> => {
            if (current) await extractFile(current, pathKey(filePath));
        },
    };
}

export type OpenBook = ReturnType<typeof createOpenBook>;
