import { createAddToCollection } from "bloom-reader-shared/backend/addToCollection";
import { createBookCollection } from "bloom-reader-shared/backend/bookCollection";
import { collectionHandlers, createCollectionItems } from "bloom-reader-shared/backend/bookHandlers";
import { createBookStorage } from "bloom-reader-shared/backend/bookStorage";
import { createDownloadFollower } from "bloom-reader-shared/backend/downloads";
import { errorWithStack } from "bloom-reader-shared/backend/errorLog";
import { oncePerValue } from "bloom-reader-shared/backend/oncePerValue";
import { createBookOpener } from "bloom-reader-shared/backend/openBook";
import { createFileOpener, type ImportDevice } from "bloom-reader-shared/backend/openFiles";
import { createArrivals } from "bloom-reader-shared/books/arrivals";
import { createBookIds } from "bloom-reader-shared/books/bookIds";
import { unpackBundle } from "bloom-reader-shared/books/bundle";
import { htmlFileOfBook } from "bloom-reader-shared/books/htmlFile";
import { openedFileKind } from "bloom-reader-shared/books/openedFiles";
import { collectionForFrontend, type StoredCollection } from "bloom-reader-shared/books/storedCollection";
import type { Arrival, Handlers } from "bloom-reader-shared/bridge/contract";
import { noFeatureHandlers } from "bloom-reader-shared/bridge/noFeatureHandlers";
import { createServer, sendEvent } from "bloom-reader-shared/bridge/server";
import type { Transport } from "bloom-reader-shared/bridge/transport";
import { decodedFileName, isBookFile, isShelfFile, nameFromPath } from "bloom-reader-shared/util/FileUtil";
import type { RemovableKeyValueStorage } from "bloom-reader-shared/util/keyValueStorage";
import { fileIn } from "bloom-reader-shared/util/Path";
import { serialQueue } from "bloom-reader-shared/util/serialQueue";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { APP_ORIGIN, BOOK_ORIGIN } from "./appScheme";
import {
    createBundleNames,
    ensureFolder,
    fileNamed,
    fileNames,
    modifiedAt,
    newFolderIn,
    readBook,
    remove,
    unzipBook,
} from "./bookFiles";
import { type DownloaderDevice, type DownloadItem, takeDownload } from "./downloader";

/** Where the backend keeps its files, as paths. */
export type DataFolders = {
    /** The user's books and shelves. */
    books: string;
    thumbnails: string;
    /** The unpacked copy of the book that shows. */
    openBooks: string;
    /** For files that no run needs from the one before. */
    temp: string;
};

/** What the backend needs from Electron. Tests give it a fake. */
export type BackendHost = {
    transport: Transport;
    storage: RemovableKeyValueStorage;
    appVersion: string;
    logError: (message: string) => void;
    /** Shows Bloom Library over the book list. */
    openLibrary: () => void;
    closeLibrary: () => void;
    setDownloadStripShown: (shown: boolean) => void;
    /** Whether the page has something that Back closes. */
    setHandlesBack: (handles: boolean) => void;
    /** Shows the system's dialog that opens files, and gives the paths of the files chosen. */
    chooseFiles: () => Promise<string[]>;
    openExternally: (url: string) => Promise<void>;
};

/** Whether the desktop opens a file without adding it to the book list: a book's source, as BloomPUB Viewer opens it. */
const isBookSource = (filePath: string) => /\.bloom(source)?$/i.test(filePath);

const urlOf = (filePath: string) => pathToFileURL(filePath).href;

/**
 * The desktop app's backend: the flows of packages/shared with Node.js's files, and the answers to the frontend's
 * requests. The app makes one, for as long as it runs.
 */
export function createBackend(folders: DataFolders, host: BackendHost) {
    const { transport, logError } = host;
    const [booksFolder, thumbsFolder, openBookFolder, tempFolder] = [
        folders.books,
        folders.thumbnails,
        folders.openBooks,
        folders.temp,
    ].map(urlOf);

    let openCount = 0;
    const bookStorage = createBookStorage({
        thumbsFolder,
        openBookFolder,
        readBook,
        // Each opening gets a folder, and so URLs, of its own, so that Chromium never shows a picture that it kept from
        // the book before.
        unzip: async (book, folder) => {
            const toFolder = `${folder}/${++openCount}`;
            await unzipBook(book, toFolder);
            return toFolder;
        },
        readText: (file) => fs.promises.readFile(fileURLToPath(file), "utf8"),
        modifiedAt,
        ensureFolder,
        remove,
    });
    const collection = createBookCollection({
        ...bookStorage,
        storage: host.storage,
        bookFolderFiles: async () =>
            fileNames(booksFolder)
                .filter((name) => isBookFile(name) || isShelfFile(name))
                .map((name) => fileIn(booksFolder, name)),
        modifiedAt,
        isReadInPlace: () => false,
        remove,
        logError,
    });
    const bookIds = createBookIds();
    const { addFile, addFileInTurn, asOneChange } = createAddToCollection(collection, bookIds.idFor);

    const moveToBooksFolder = async (from: string, name: string) => {
        ensureFolder(booksFolder);
        const to = fileNamed(booksFolder, name);
        await fs.promises.rename(fileURLToPath(from), fileURLToPath(to));
        return to;
    };
    const importDevice: ImportDevice = {
        nameOf: decodedFileName,
        // The backend shows the dialog itself, because several files may be chosen in it (see openFiles).
        pickFile: async () => undefined,
        newFolder: () => newFolderIn(tempFolder),
        modifiedOf: (file) => modifiedAt(file) ?? 0,
        inBooksFolder: (name) => {
            const file = fileNamed(booksFolder, name);
            const modified = modifiedAt(file);
            return modified === undefined ? undefined : { path: file, modified };
        },
        bookIdOf: (file) => bookStorage.bookInstanceIdOf(file, ""),
        copy: (from, to) => fs.promises.copyFile(fileURLToPath(from), fileURLToPath(to)),
        unpackBundle: async (bundle, folder, onWhole) => {
            const file = await fs.promises.open(fileURLToPath(bundle));
            const nameToSave = createBundleNames();
            // Each item is unpacked here, and gets its own name once its book's id can be read.
            const item = fileIn(folder, "item");
            const mayReplace = async (name: string) => {
                const there = fileNamed(booksFolder, name);
                if (modifiedAt(there) === undefined) return true;
                const idOf = (file: string) => bookStorage.bookInstanceIdOf(file, "");
                const id = await idOf(item);
                return id !== undefined && id === (await idOf(there));
            };
            try {
                await unpackBundle(
                    async (length) => {
                        const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length);
                        return buffer.subarray(0, bytesRead);
                    },
                    async () => {
                        const toPath = fileURLToPath(item);
                        const to = await fs.promises.open(toPath, "w");
                        return {
                            write: (bytes) => to.writeFile(bytes),
                            close: () => to.close(),
                            remove: () => fs.promises.rm(toPath, { force: true }),
                        };
                    },
                    async (name) => {
                        const saveAs = await nameToSave(name, mayReplace);
                        await fs.promises.rename(fileURLToPath(item), fileURLToPath(fileIn(folder, saveAs)));
                        await onWhole(saveAs);
                    }
                );
            } finally {
                await file.close();
            }
        },
        checkBook: (file) => bookStorage.checkBookFile(file, ""),
        checkShelf: bookStorage.checkShelfFile,
        moveToBooksFolder,
        add: async (file) => (await addFileInTurn(file)).item,
        asOneChange,
        remove,
        logError,
    };
    // The file that the user opened is the one to read, so no newer copy in the book list stays in its place.
    const fileOpener = createFileOpener(importDevice, { keepNewerCopy: false });

    const arrivals = createArrivals(() => sendEvent(transport, "arrivalsWaiting", {}));

    let downloadCount = 0;
    const downloaderDevice: DownloaderDevice = {
        newFilePath: () => {
            ensureFolder(tempFolder);
            return path.join(folders.temp, `download-${++downloadCount}`);
        },
        urlOf,
        move: async (from, to) => {
            ensureFolder(booksFolder);
            await fs.promises.rename(from, fileURLToPath(to));
        },
        removeFile: (file) => remove(urlOf(file)),
    };
    const downloads = createDownloadFollower(
        {
            changed: (params) => sendEvent(transport, "downloadsChanged", params),
            ended: () => sendEvent(transport, "downloadsEnded", {}),
        },
        {
            pathFor: (fileName, extension) => fileNamed(booksFolder, fileName + extension),
            check: async (file, kind) => {
                if (kind === "shelf") await bookStorage.checkShelfFile(file);
                else await bookStorage.checkBookFile(file, "");
            },
            add: addFile,
            // The desktop sends no analytics.
            track: () => {},
        }
    );

    /** Opens a book's source by its own path, after a check that the reader can open it. */
    async function openSource(filePath: string): Promise<Arrival> {
        const file = urlOf(filePath);
        try {
            await bookStorage.checkBookFile(file, "");
            return { outcome: "opened", bookId: bookIds.idFor(file) };
        } catch (e) {
            logError(`Could not open ${filePath}: ${errorWithStack(e)}`);
            return { outcome: "failed", fileName: path.basename(filePath), problem: "unreadableBook" };
        }
    }

    async function addOpenedFile(filePath: string, open: boolean): Promise<Arrival> {
        const { keptNewer: _, ...arrival } = await fileOpener.importFile(urlOf(filePath));
        return arrival.outcome === "added" && open ? { ...arrival, open: true } : arrival;
    }

    const oneAtATime = serialQueue();
    /**
     * Opens the files at these paths, however the user opened them: each book, shelf and bundle is added to the book
     * list, and the last book shows. As on Android, the book list comes to the front first.
     */
    function openFiles(filePaths: string[]): Promise<void> {
        if (filePaths.length === 0) return Promise.resolve();
        host.closeLibrary();
        sendEvent(transport, "closeBook", {});
        const toShow = filePaths.findLast((p) => isBookSource(p) || openedFileKind(path.basename(p)) === "book");
        return oneAtATime(async () => {
            for (const filePath of filePaths) {
                if (!isBookSource(filePath)) arrivals.fileSent(await addOpenedFile(filePath, filePath === toShow));
                else if (filePath === toShow) arrivals.fileSent(await openSource(filePath));
            }
        });
    }

    const chooseAndOpenFiles = async () => openFiles(await host.chooseFiles());

    const openBook = createBookOpener({
        unpack: bookStorage.openBookForReading,
        htmlFileIn: (folder) => {
            const htmlFile = htmlFileOfBook(fileNames(folder));
            if (!htmlFile) throw new Error("The book has no HTML file.");
            return htmlFile;
        },
    });

    const frontendCollection = (stored: StoredCollection) =>
        collectionForFrontend(
            stored,
            (book) => bookIds.idFor(book.filepath),
            () => false
        );
    const handlers: Handlers = {
        ...noFeatureHandlers,
        ...collectionHandlers({
            items: createCollectionItems(collection.getCurrentCollection, bookIds.pathFor),
            collectionForFrontend: () => frontendCollection(collection.getCurrentCollection()),
            // The time makes a new URL for a book that changed, so that Chromium does not show the old picture.
            thumbnailUrl: (thumbnail, bookModifiedAt) =>
                `${APP_ORIGIN}/thumbs/${nameFromPath(thumbnail)}?${bookModifiedAt}`,
            deleteBookOrShelf: collection.deleteBookOrShelf,
        }),
        openBook: async ({ bookId }) => {
            const { folder, htmlFile } = await openBook(bookIds.pathFor(bookId));
            return { url: fileIn(`${BOOK_ORIGIN}/${nameFromPath(folder)}`, htmlFile), inWindow: true };
        },
        openLibrary: host.openLibrary,
        showBookList: host.closeLibrary,
        cancelDownloads: downloads.cancelAll,
        takeDownloads: downloads.take,
        setDownloadStripShown: ({ shown }) => host.setDownloadStripShown(shown),
        setHandlesBack: ({ handles }) => {
            host.setHandlesBack(handles);
        },
        takeArrivals: arrivals.take,
        // What the user chose arrives as every other file that the user opens does.
        openFileFromDevice: async () => {
            await chooseAndOpenFiles();
            return { outcome: "none" };
        },
        getAppVersion: () => ({ version: host.appVersion, features: [] }),
        openExternally: ({ url }) => host.openExternally(url),
    };

    /** Adds the sample book, once for each version of it, so that one that the user deletes stays deleted. */
    async function addSampleBook(samplePath: string): Promise<void> {
        const sample = await fs.promises.readFile(samplePath);
        const hash = createHash("sha256").update(sample).digest("hex");
        await oncePerValue(host.storage, "bloomreader.sampleBooksHash", hash, async () => {
            ensureFolder(booksFolder);
            const file = fileNamed(booksFolder, path.basename(samplePath));
            await fs.promises.copyFile(samplePath, fileURLToPath(file));
            await collection.importBookToCollection(file);
        });
    }

    return {
        /** Gets the book list ready, and answers the frontend from then on. */
        async start(samplePath: string): Promise<void> {
            [openBookFolder, tempFolder].forEach(remove);
            await collection.loadStoredCollection();
            await addSampleBook(samplePath).catch((e) =>
                logError(`Could not add the sample book: ${errorWithStack(e)}`)
            );
            collection.subscribeToCollectionChanges((stored) =>
                sendEvent(transport, "collectionChanged", frontendCollection(stored))
            );
            createServer(transport, handlers);
            // The book list shows the books of the last run meanwhile, and hears of what changed.
            collection
                .syncCollectionAndFetch()
                .catch((e) => logError(`Could not read the books folder: ${errorWithStack(e)}`));
        },
        openFiles,
        /** Opens what the user chooses in the system's dialog. */
        chooseAndOpenFiles,
        /** Downloads what a page of Bloom Library offers. */
        downloadOffered(item: DownloadItem, url: string, sourcePage: string): void {
            void downloads.follow(takeDownload(downloaderDevice, item, url, sourcePage));
        },
    };
}

export type Backend = ReturnType<typeof createBackend>;
