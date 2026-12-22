import { unpackBundle } from "bloom-reader-shared/books/bundle";
import { openedFileKind, repeatedDownloadOf, repeatNumber, savedFileName } from "bloom-reader-shared/books/openedFiles";
import type { Arrival, FileImport } from "bloom-reader-shared/bridge/contract";
import { describeError } from "bloom-reader-shared/bridge/envelope";
import type { BookOrShelf } from "bloom-reader-shared/models/BookOrShelf";
import { File, FileMode } from "expo-file-system";
import { Locations } from "../constants/Locations";
import { errorWithStack, logError } from "../util/ErrorLog";
import { fileDisplayName } from "../util/fileDisplayName";
import { ensureFolder, newCacheFolder, safeUnlink } from "../util/FileUtil";
import { Path } from "../util/Path";
import { addFileInTurn, asOneChange } from "./addToCollection";
import { bookInstanceIdOf, checkBookFile, checkShelfFile } from "./BookStorage";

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
    /** The `bookInstanceId` in a book's meta.json, or undefined when it has none. It may use a new folder in `folder`. */
    bookIdOf: (path: string, folder: string) => Promise<string | undefined>;
    /** Copies the file at a URI to a path. */
    copy: (uri: string, toPath: string) => Promise<void>;
    /**
     * Unpacks the books and shelves of the bundle at a path into a folder, as unpackBundle does, and hands `onWhole` the
     * name of each whole file before it unpacks the next.
     */
    unpackBundle: (bundlePath: string, folder: string, onWhole: (name: string) => Promise<void>) => Promise<unknown>;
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
};

/** The path of a file in a folder. A name may hold characters that a URL must escape. */
export function fileIn(folder: string, name: string): string {
    return Path.join(folder, encodeURIComponent(name));
}

const device: ImportDevice = {
    nameOf: fileDisplayName,
    pickFile: async () => {
        const picked = await File.pickFileAsync();
        return picked.canceled ? undefined : picked.result.uri;
    },
    newFolder: () => newCacheFolder("import"),
    modifiedOf: (uri) => {
        try {
            return new File(uri).modificationTime ?? 0;
        } catch {
            return 0;
        }
    },
    inBooksFolder: (name) => {
        const path = fileIn(Locations.BooksFolder, name);
        const file = new File(path);
        return file.exists ? { path, modified: file.modificationTime ?? 0 } : undefined;
    },
    bookIdOf: (path, folder) => bookInstanceIdOf(path, Path.join(folder, "id/")),
    copy: (uri, toPath) => new File(uri).copy(new File(toPath)),
    unpackBundle: async (bundlePath, folder, onWhole) => {
        const bundle = new File(bundlePath).open(FileMode.ReadOnly);
        try {
            await unpackBundle(
                (length) => bundle.readBytes(length),
                (name) => {
                    const path = fileIn(folder, name);
                    const file = new File(path);
                    file.create({ overwrite: true });
                    const handle = file.open();
                    return {
                        write: (bytes) => handle.writeBytes(bytes),
                        close: () => handle.close(),
                        remove: () => safeUnlink(path),
                    };
                },
                onWhole
            );
        } finally {
            bundle.close();
        }
    },
    checkBook: (path, folder) => checkBookFile(path, Path.join(folder, "unzipped/")),
    checkShelf: checkShelfFile,
    moveToBooksFolder: async (path, name) => {
        ensureFolder(Locations.BooksFolder);
        const savedPath = fileIn(Locations.BooksFolder, name);
        // The two folders are on the same file system, so this renames the file in one step.
        await new File(path).move(new File(savedPath), { overwrite: true });
        return savedPath;
    },
    add: async (path) => (await addFileInTurn(path)).item,
    asOneChange,
    remove: safeUnlink,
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
 * newer than the file sent stays, and the file is not copied.
 */
export function createFileOpener(d: ImportDevice = device) {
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
            logError(`[openFiles] ${name} in ${fileName} cannot be read: ${errorWithStack(e)}`);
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
        // The bundle's books that are in the books folder: the name and id that each came with, and the name and path
        // that it was saved under.
        const added: { name: string; bookId?: string; savedAs: string; path: string }[] = [];
        const downloadName = (name: string) => repeatedDownloadOf(name) ?? name;
        try {
            await d.unpackBundle(bundlePath, folder, async (name) => {
                count++;
                const path = fileIn(folder, name);
                const saveAs = savedFileName(name);
                const checked = await readable(name, path, folder, fileName);
                if (checked) {
                    const { bookId } = checked;
                    // Another download of this book in this bundle. The later download has the higher number.
                    const other = added.find(
                        (b) => bookId && b.bookId === bookId && downloadName(b.name) === downloadName(saveAs)
                    );
                    if (other && repeatNumber(saveAs) < repeatNumber(other.name)) return d.remove(path);
                    const savedAs = other?.savedAs ?? (await nameToSave(saveAs, bookId, folder));
                    // A repeated download that took the name of this book, which is another book, goes back to its own
                    // name, so that the bundle keeps both in whatever order it holds them.
                    const displaced = added.find((b) => b !== other && b.savedAs === savedAs && b.name !== savedAs);
                    if (displaced) {
                        displaced.path = await d.moveToBooksFolder(displaced.path, displaced.name);
                        displaced.savedAs = displaced.name;
                        await d.add(displaced.path);
                    }
                    const saved = { name: saveAs, bookId, savedAs, path: await d.moveToBooksFolder(path, savedAs) };
                    if (other) Object.assign(other, saved);
                    else added.push(saved);
                    await d.add(saved.path);
                    return;
                }
                const bad = `${saveAs}-BAD`;
                await d.moveToBooksFolder(path, bad);
                renamed.push(bad);
            });
            if (count === 0) failure = new Error("The bundle holds no books or shelves.");
        } catch (e) {
            failure = e;
        }
        const withRenamed = renamed.length ? { renamed } : {};
        if (failure === undefined) return { outcome: "bundleAdded", ...withRenamed };
        logError(`[openFiles] Could not add all of ${fileName}: ${errorWithStack(failure)}`);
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
            const kept = d.inBooksFolder(name);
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
            logError(`[openFiles] Could not add ${fileName}: ${errorWithStack(e)}`);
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
