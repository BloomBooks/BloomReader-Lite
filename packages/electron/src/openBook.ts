import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Entry, ZipFile } from "yauzl";
import { closeZip, openZip, saveEntry, unzippedPath } from "./bookFiles";

type Open = {
    folderPath: string;
    zip: ZipFile;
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
    let current: Open | undefined;
    let extractionCount = 0;

    async function extractTo(book: Open, entry: Entry, filePath: string): Promise<void> {
        // Beside the book's folder, so that no file that is only partly there has the name of one of the book's.
        const partialPath = `${book.folderPath}.partial-${++extractionCount}`;
        try {
            await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
            await saveEntry(book.zip, entry, partialPath);
            await fs.promises.rename(partialPath, filePath);
        } catch (e) {
            await fs.promises.rm(partialPath, { force: true });
            throw e;
        }
    }

    return {
        /**
         * Opens a book, whose files go into the folder, and gives their names. Both are file:// URLs. The book opened
         * before must be closed.
         */
        open: async (book: string, folder: string): Promise<string[]> => {
            const folderPath = fileURLToPath(folder);
            await fs.promises.mkdir(folderPath, { recursive: true });
            // Windows does not replace a file by a name that it was opened by. So the zip is opened by a second name, which
            // it does not need once it is open, and a new version can take the book's own name while the user reads the
            // old one. A file that cannot have one opens by its own name, such as a .bloomSource on a USB drive, because a
            // second name is on the same disk. The app's own books are on the app's disk.
            const linkPath = `${folderPath}.zip`;
            const linked = await fs.promises.link(fileURLToPath(book), linkPath).then(
                () => true,
                () => false
            );
            const { zip, entries } = linked
                ? await openZip(pathToFileURL(linkPath).href).finally(() =>
                      // One that stays goes with the folder of the openings, when the book closes.
                      fs.promises.rm(linkPath).catch((e) => console.warn(`Could not delete ${linkPath}.`, e))
                  )
                : await openZip(book);
            current = {
                folderPath,
                zip,
                entries: new Map(
                    [...entries].map(([name, entry]) => [pathKey(path.join(folderPath, unzippedPath(name))), entry])
                ),
                extracted: new Map(),
            };
            return [...entries.keys()];
        },
        /** Closes the open book, if one is open, once none of its files is being extracted. */
        close: async (): Promise<void> => {
            const book = current;
            current = undefined;
            if (!book) return;
            await Promise.allSettled(book.extracted.values());
            await closeZip(book.zip);
        },
        /**
         * Extracts the file that goes at a path, unless it is there already. It does nothing for a path that is not one of
         * the open book's, and throws when the file is damaged.
         */
        extract: async (filePath: string): Promise<void> => {
            const book = current;
            const key = pathKey(filePath);
            const entry = book?.entries.get(key);
            if (!book || !entry) return;
            const extraction = book.extracted.get(key) ?? extractTo(book, entry, filePath);
            book.extracted.set(key, extraction);
            try {
                await extraction;
            } catch (e) {
                // A later request tries again, as after the disk was full.
                book.extracted.delete(key);
                throw e;
            }
        },
    };
}

export type OpenBook = ReturnType<typeof createOpenBook>;
