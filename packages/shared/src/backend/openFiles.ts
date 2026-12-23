import { downloadOf, openedFileKind, repeatedDownloadOf, savedFileName } from "../books/openedFiles";
import type { Arrival, FileImport } from "../bridge/contract";
import { describeError } from "../bridge/envelope";
import type { BookOrShelf } from "../models/BookOrShelf";
import { decodedFileName } from "../util/FileUtil";
import { fileIn } from "../util/Path";
import { errorWithStack } from "./errorLog";

/** What the file opener needs from the device. Tests give it a fake. Paths are file:// URLs. */
export type ImportDevice = {
    /** The name of the file at a URI that another app sent or that the picker gave. */
    nameOf: (uri: string) => string;
    /** Shows the system's file picker, and gives the URI of the file picked, or undefined when the user picks none. */
    pickFile: () => Promise<string | undefined>;
    /** Makes a new, empty folder for one import's files, outside the books folder. */
    newFolder: () => string;
    /** When the file at a URI last changed, in milliseconds since 1970, or 0 when the device cannot tell. */
    modifiedOf: (uri: string) => number;
    /** The file of a name in the books folder, with when it last changed, or undefined when there is none. */
    inBooksFolder: (name: string) => { path: string; modified: number } | undefined;
    /**
     * Gives the same text for the names that the books folder takes as one name, on a device where names that differ can
     * name one file. Without it, each name is a file of its own.
     */
    nameKey?: (name: string) => string;
    /** The `bookInstanceId` in a book's meta.json, or undefined when it has none. It may use a new folder in `folder`. */
    bookIdOf: (path: string, folder: string) => Promise<string | undefined>;
    /** Copies the file at a URI to a path. */
    copy: (uri: string, toPath: string) => Promise<void>;
    /**
     * Unpacks the books and shelves of the bundle at a path into a folder, as unpackBundle does, and hands `onWhole` the
     * name of each whole file before it unpacks the next, with its path when that is not the name in the folder.
     */
    unpackBundle: (
        bundlePath: string,
        folder: string,
        onWhole: (name: string, path?: string) => Promise<void>
    ) => Promise<unknown>;
    /**
     * Throws unless the file is a book that the app can read, and gives the `bookInstanceId` in its meta.json, or
     * undefined when it has none. It may use a new folder in `folder`, and deletes it.
     */
    checkBook: (path: string, folder: string) => Promise<string | undefined>;
    /** Throws unless the file is a shelf that the app can read. */
    checkShelf: (path: string) => Promise<void>;
    /** Moves a file into the books folder under a name, in place of any file of that name, and gives its new path. */
    moveToBooksFolder: (path: string, name: string) => Promise<string>;
    /** Puts the book or shelf file into the collection, as its name says it is, and gives it as the frontend sees it. */
    add: (path: string) => Promise<BookOrShelf>;
    /** Runs a task that adds many files, so that they reach the stored collection and the book list as one change. */
    asOneChange: <T>(task: () => Promise<T>) => Promise<T>;
    /** Deletes a file or folder. */
    remove: (path: string) => void;
    logError: (message: string) => void;
};

/**
 * What became of a file, and, for one that was added, whether the books folder already had a newer copy of it, which
 * stays, so that nothing was copied.
 */
export type Imported = Arrival & { keptNewer?: true };

// Whether an error says that the device is full, as the existing Bloom Reader tells from Android's ENOSPC.
function isOutOfSpace(error: unknown): boolean {
    return /ENOSPC|No space left/i.test(describeError(error));
}

/**
 * Adds the files that other apps send and that the user picks, as the existing Bloom Reader does: a book or shelf is
 * copied into the books folder, in place of a file of the same name, and added to the collection; a bundle's books and
 * shelves are all added. A single book or shelf is checked before it is moved into the books folder, so one that
 * cannot be read leaves nothing behind and no copy replaced. As in the existing Bloom Reader, a bundle's book or shelf
 * that cannot be read is put in the books folder with `-BAD` after its name, where the book list does not show it, and
 * a bundle that fails partway, such as on a device that fills up, keeps the items unpacked before it failed. Each item
 * of a bundle is checked and added before the next is unpacked. The name of the file chooses what to do with it (see
 * openedFileKind).
 *
 * A book named as a browser names a repeated download, such as `Book (1).bloompub`, takes the place of `Book.bloompub`
 * when both have the same `bookInstanceId` (see repeatedDownloadOf), whether it came alone or in a bundle. When a
 * bundle holds several downloads of one book, the last download is the one kept, whatever their order. One more rule of
 * the existing Bloom Reader applies to a single book or shelf, not to a bundle's: a copy in the books folder that is
 * newer than the file sent stays, and the file is not copied, unless `keepNewerCopy` is false.
 */
export function createFileOpener(d: ImportDevice, { keepNewerCopy = true } = {}) {
    // The name of the book named `name`, whose bookInstanceId is `id`, when it repeats a book as a browser names a
    // repeated download and both have the same bookInstanceId; otherwise `name`.
    // As the existing Bloom Reader's getBookId, a kept book whose id cannot be read counts as a different book.
    async function nameToSave(name: string, id: string | undefined, folder: string): Promise<string> {
        if (!id) return name;
        const original = repeatedDownloadOf(name);
        const kept = original && d.inBooksFolder(original);
        if (!original || !kept) return name;
        const keptId = await d.bookIdOf(kept.path, folder).catch(() => undefined);
        return id === keptId ? original : name;
    }

    // Checks the bundle's book or shelf `name`, unpacked at `path`, and gives the book's id (none for a shelf), or false
    // when it cannot be read. A check that runs out of space says nothing about the item, so it throws, and the item and
    // the ones after it are left out, not renamed.
    async function readable(
        name: string,
        path: string,
        folder: string,
        fileName: string
    ): Promise<{ bookId?: string } | false> {
        try {
            if (openedFileKind(name) !== "shelf") return { bookId: await d.checkBook(path, folder) };
            await d.checkShelf(path);
            return {};
        } catch (e) {
            if (isOutOfSpace(e)) throw e;
            d.logError(`[openFiles] ${name} in ${fileName} cannot be read: ${errorWithStack(e)}`);
            return false;
        }
    }

    // Adds the books and shelves of the bundle at `bundlePath` (see createFileOpener), each before the next is unpacked.
    // A failure, as on a device that fills up, ends the bundle there, and the user still hears of the items renamed
    // before it. Its items are not highlighted.
    async function importBundle(bundlePath: string, folder: string, fileName: string): Promise<Imported> {
        let count = 0;
        const renamed: string[] = [];
        let failure: unknown;
        const keyOf = (name: string) => d.nameKey?.(name) ?? name;
        // The bundle's books that are in the books folder, by the key of the name that each was saved under: the name of its
        // file, the name and id that it came with, and its path.
        const added = new Map<string, { savedAs: string; name: string; bookId?: string; path: string }>();
        try {
            await d.unpackBundle(bundlePath, folder, async (name, path = fileIn(folder, name)) => {
                count++;
                const saveAs = savedFileName(name);
                const checked = await readable(name, path, folder, fileName);
                if (!checked) {
                    const bad = `${saveAs}-BAD`;
                    await d.moveToBooksFolder(path, bad);
                    renamed.push(bad);
                    return;
                }
                const { bookId } = checked;
                // Another download of this book in this bundle. The later download has the higher number.
                const { of, number } = downloadOf(saveAs);
                const other = [...added.values()].find(
                    (book) => bookId && book.bookId === bookId && keyOf(downloadOf(book.name).of) === keyOf(of)
                );
                if (other && number < downloadOf(other.name).number) return d.remove(path);
                const wanted = other?.savedAs ?? (await nameToSave(saveAs, bookId, folder));
                const there = other ? undefined : added.get(keyOf(wanted));
                // The file's name as it is, by which the collection knows it.
                const savedAs = there?.savedAs ?? wanted;
                if (there && keyOf(there.name) !== keyOf(savedAs)) {
                    // A repeated download took the name of this book, which is another book. It goes back to its own
                    // name, so that the bundle keeps both in whatever order it holds them.
                    const back = await d.moveToBooksFolder(there.path, there.name);
                    added.set(keyOf(there.name), { ...there, savedAs: decodedFileName(back), path: back });
                    await d.add(back);
                }
                const saved = await d.moveToBooksFolder(path, savedAs);
                added.set(keyOf(savedAs), { savedAs: decodedFileName(saved), name: saveAs, bookId, path: saved });
                await d.add(saved);
            });
            if (count === 0) failure = new Error("The bundle holds no books or shelves.");
        } catch (e) {
            failure = e;
        }
        const withRenamed = renamed.length ? { renamed } : {};
        if (failure === undefined) return { outcome: "bundleAdded", ...withRenamed };
        d.logError(`[openFiles] Could not add all of ${fileName}: ${errorWithStack(failure)}`);
        const problem = isOutOfSpace(failure) ? "noSpace" : "unreadableBundle";
        return { outcome: "failed", fileName, problem, ...withRenamed };
    }

    async function importFile(uri: string): Promise<Imported> {
        const fileName = d.nameOf(uri);
        const kind = openedFileKind(fileName);
        if (!kind) {
            console.warn(`[openFiles] ${fileName} is not a Bloom Reader file.`);
            return { outcome: "failed", fileName, problem: "notBloomFile" };
        }
        const sentAt = kind === "bundle" ? 0 : d.modifiedOf(uri);
        // The existing Bloom Reader means to keep a newer copy in the books folder ("We already had this book (or a
        // newer version of it)"), though its comparison is the other way round.
        const keepNewer = async (name: string): Promise<Imported | undefined> => {
            const kept = keepNewerCopy ? d.inBooksFolder(name) : undefined;
            if (kept && sentAt > 0 && kept.modified > sentAt)
                return { outcome: "added", item: await d.add(kept.path), keptNewer: true };
        };
        let folder: string | undefined;
        try {
            const copy = savedFileName(fileName);
            const keptCopy = await keepNewer(copy);
            if (keptCopy) return keptCopy;
            const importFolder = (folder = d.newFolder());
            const copyPath = fileIn(importFolder, copy);
            await d.copy(uri, copyPath);
            if (kind === "bundle") return await d.asOneChange(() => importBundle(copyPath, importFolder, fileName));
            // The bookInstanceId of a book, which its check reads.
            const bookId = kind === "shelf" ? (await d.checkShelf(copyPath), undefined) : await d.checkBook(copyPath, importFolder);
            // A book may be saved under the name of the book that it repeats.
            const name = kind === "book" ? await nameToSave(copy, bookId, importFolder) : copy;
            const keptOriginal = name !== copy ? await keepNewer(name) : undefined;
            if (keptOriginal) return keptOriginal;
            return { outcome: "added", item: await d.add(await d.moveToBooksFolder(copyPath, name)) };
        } catch (e) {
            d.logError(`[openFiles] Could not add ${fileName}: ${errorWithStack(e)}`);
            let problem: "unreadableBook" | "noSpace" | "unreadableBundle" = "unreadableBook";
            if (kind === "bundle") problem = isOutOfSpace(e) ? "noSpace" : "unreadableBundle";
            return { outcome: "failed", fileName, problem };
        } finally {
            if (folder !== undefined) d.remove(folder);
        }
    }

    return {
        /** Shows the file picker and adds the file picked. */
        async pickAndImport(): Promise<FileImport> {
            const uri = await d.pickFile();
            return uri ? importFile(uri) : { outcome: "none" };
        },
        /**
         * Adds the file at a URI: a file that another app sent, a book that arrived over WiFi from Bloom Editor, at a
         * file:// URI, or a book or shelf that a search for lost books found, at a content:// URI.
         */
        importFile,
    };
}

export type FileOpener = ReturnType<typeof createFileOpener>;
