import { unpackBundle } from "@shared/books/bundle";
import { openedFileKind, savedFileName } from "@shared/books/openedFiles";
import type { FileImport } from "@shared/bridge/contract";
import { describeError } from "@shared/bridge/envelope";
import type { Book, BookOrShelf, Shelf } from "@shared/models/BookOrShelf";
import { File, FileMode } from "expo-file-system";
import { Locations } from "../constants/Locations";
import type { AddedBooksMethod } from "../util/BRAnalytics";
import { fileDisplayName } from "../util/fileDisplayName";
import { ensureFolder, safeUnlink } from "../util/FileUtil";
import { Path } from "../util/Path";
import { addBookFile, addShelfFile } from "./addToCollection";
import { checkBookFile, checkShelfFile } from "./BookStorage";

/** What the file opener needs from the device. Tests give it a fake. Paths are file:// URLs. */
export type ImportDevice = {
    /** The name of the file at a URI that another app sent or that the picker gave. */
    nameOf: (uri: string) => string;
    /** Shows the system's file picker, and gives the URI of the file picked, or undefined when the user picks none. */
    pickFile: () => Promise<string | undefined>;
    /** Makes a new, empty folder for one import's files, outside the books folder. */
    newFolder: () => string;
    /** Copies the file at a URI to a path. */
    copy: (uri: string, toPath: string) => Promise<void>;
    /** Unpacks the books and shelves of the bundle at a path into a folder, as unpackBundle does. */
    unpackBundle: (bundlePath: string, folder: string) => Promise<string[]>;
    /** Throws unless the file is a book that the app can read. It may use a new folder in `folder`, and deletes it. */
    checkBook: (path: string, folder: string) => Promise<void>;
    /** Throws unless the file is a shelf that the app can read. */
    checkShelf: (path: string) => Promise<void>;
    /** Moves a file into the books folder under a name, in place of any file of that name, and gives its new path. */
    moveToBooksFolder: (path: string, name: string) => Promise<string>;
    /** Puts the book file into the collection, and gives the book as the frontend sees it. */
    addBook: (path: string, method: AddedBooksMethod) => Promise<Book>;
    /** Puts the shelf file into the collection, and gives the shelf as the frontend sees it. */
    addShelf: (path: string) => Promise<Shelf>;
    /** Deletes a file or folder. */
    remove: (path: string) => void;
};

/** The path of a file in a folder. A name may hold characters that a URL must escape. */
export function fileIn(folder: string, name: string): string {
    return Path.join(folder, encodeURIComponent(name));
}

let folderCount = 0;

const device: ImportDevice = {
    nameOf: fileDisplayName,
    pickFile: async () => {
        const picked = await File.pickFileAsync();
        return picked.canceled ? undefined : picked.result.uri;
    },
    newFolder: () => {
        // In the cache, so that a folder that an import could not delete, if the app stopped, is not kept for ever.
        const folder = Path.join(Locations.CacheFolder, "import", `${++folderCount}`);
        safeUnlink(folder);
        ensureFolder(folder);
        return folder;
    },
    copy: (uri, toPath) => new File(uri).copy(new File(toPath)),
    unpackBundle: async (bundlePath, folder) => {
        const bundle = new File(bundlePath).open(FileMode.ReadOnly);
        try {
            return await unpackBundle(
                (length) => bundle.readBytes(length),
                (name) => {
                    const file = new File(fileIn(folder, name));
                    file.create({ overwrite: true });
                    const handle = file.open();
                    return {
                        write: (bytes) => handle.writeBytes(bytes),
                        close: () => handle.close(),
                    };
                }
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
    addBook: addBookFile,
    addShelf: addShelfFile,
    remove: safeUnlink,
};

// Whether an error says that the device is full, as the existing Bloom Reader tells from Android's ENOSPC.
function isOutOfSpace(error: unknown): boolean {
    return /ENOSPC|No space left/i.test(describeError(error));
}

/**
 * Adds the files that other apps send and that the user picks, as the existing Bloom Reader does: a book or shelf is
 * copied into the books folder, in place of a file of the same name, and added to the collection; a bundle's books and
 * shelves are all added. Every file is checked before any is moved into the books folder, so one that cannot be read,
 * or a bundle with any book or shelf that cannot, leaves nothing behind and no copy replaced. A failure after the
 * check, such as a device that fills up while a bundle's books are added, keeps the items added before it. The name
 * of the file chooses what to do with it (see openedFileKind).
 */
export function createFileOpener(d: ImportDevice = device) {
    // The URI of the file that another app sent, until the book list asks for it. A promise, because the URI that
    // started the app arrives asynchronously, and the book list may ask before it has.
    let received: Promise<string | undefined> = Promise.resolve(undefined);

    async function importFile(uri: string, method: AddedBooksMethod): Promise<FileImport> {
        const fileName = d.nameOf(uri);
        const kind = openedFileKind(fileName);
        if (!kind) {
            console.warn(`[openFiles] ${fileName} is not a Bloom Reader file.`);
            return { outcome: "failed", fileName, problem: "notBloomFile" };
        }
        const folder = d.newFolder();
        try {
            const copy = savedFileName(fileName);
            const copyPath = fileIn(folder, copy);
            await d.copy(uri, copyPath);
            // The names of the books and shelves in the folder.
            let names = [copy];
            if (kind === "bundle") {
                names = await d.unpackBundle(copyPath, folder);
                if (names.length === 0) throw new Error("The bundle holds no books or shelves.");
            }
            const isShelf = (name: string) => openedFileKind(name) === "shelf";
            for (const name of names) {
                const path = fileIn(folder, name);
                await (isShelf(name) ? d.checkShelf(path) : d.checkBook(path, folder));
            }

            const items: BookOrShelf[] = [];
            for (const name of names) {
                const saved = await d.moveToBooksFolder(fileIn(folder, name), savedFileName(name));
                items.push(await (isShelf(name) ? d.addShelf(saved) : d.addBook(saved, method)));
            }
            // A single book or shelf is the only item; a bundle's items are not highlighted.
            return kind === "bundle"
                ? { outcome: "bundleAdded" }
                : { outcome: "added", item: items[0] };
        } catch (e) {
            console.warn(`[openFiles] Could not add ${fileName}: ${describeError(e)}`);
            let problem: "unreadableBook" | "noSpace" | "unreadableBundle" = "unreadableBook";
            if (kind === "bundle") problem = isOutOfSpace(e) ? "noSpace" : "unreadableBundle";
            return { outcome: "failed", fileName, problem };
        } finally {
            d.remove(folder);
        }
    }

    return {
        /**
         * Keeps the URI of a file that another app sent, or a promise of it, until `importReceived`. A later file takes
         * its place.
         */
        receive(uri: string | Promise<string | undefined>): void {
            received = Promise.resolve(uri);
        },
        /** Adds the file that another app sent last, once. */
        async importReceived(): Promise<FileImport> {
            const waiting = received;
            received = Promise.resolve(undefined);
            const uri = await waiting;
            return uri ? importFile(uri, "FileIntent") : { outcome: "none" };
        },
        /** Shows the file picker and adds the file picked. */
        async pickAndImport(): Promise<FileImport> {
            const uri = await d.pickFile();
            return uri ? importFile(uri, "FileIntent") : { outcome: "none" };
        },
        /** Adds a book that arrived over WiFi from Bloom Editor, at a file:// URI. */
        importFromWifi: (uri: string): Promise<FileImport> => importFile(uri, "Wifi"),
    };
}

export type FileOpener = ReturnType<typeof createFileOpener>;
