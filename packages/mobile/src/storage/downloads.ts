import {
    downloadFileName,
    isShelfDownload,
    titleFromFileName,
} from "@shared/books/downloadNames";
import type { BackendEventParams, Downloads } from "@shared/bridge/contract";
import { describeError } from "@shared/bridge/envelope";
import type { Book, BookOrShelf, Shelf } from "@shared/models/BookOrShelf";
import type { DownloadTask } from "expo-file-system";
import { track } from "../analytics/analytics";
import { downloadBook } from "../analytics/events";
import { Locations } from "../constants/Locations";
import { ensureFolder } from "../util/FileUtil";
import { Path } from "../util/Path";
import { addBookFile, addShelfFile } from "./addToCollection";
import { downloadBookFile } from "./downloadBook";

type DownloadEvent =
    | "downloadProgress"
    | "downloadDone"
    | "downloadFailed"
    | "downloadCancelled";

/** Sends a download event of the bridge contract to the frontend. Each carries the downloads still running. */
export type EmitDownloadEvent = <E extends DownloadEvent>(
    event: E,
    params: BackendEventParams<E> & { downloads: Downloads }
) => void;

/** What the download service needs from the device. Tests give it a fake. */
export type DownloadDevice = {
    /** The path of the book file for a name from downloadFileName. */
    bookPathFor: (fileName: string) => string;
    /** Downloads the file to the path given, as downloadBookFile does. */
    download: typeof downloadBookFile;
    /**
     * Puts the downloaded book into the collection, and gives the book as the frontend sees it.
     * @param sourcePage The Bloom Library page that asked for the download, for the analytics event.
     */
    addBook: (bookPath: string, sourcePage?: string) => Promise<Book>;
    /** The path of the shelf file for a name from downloadFileName. */
    shelfPathFor: (fileName: string) => string;
    /** Puts the downloaded shelf into the collection, and gives the shelf as the frontend sees it. */
    addShelf: (shelfPath: string) => Promise<Shelf>;
};

const device: DownloadDevice = {
    bookPathFor: (fileName) => {
        ensureFolder(Locations.BooksFolder);
        return Path.join(Locations.BooksFolder, `${fileName}.bloompub`);
    },
    download: downloadBookFile,
    // As in the existing Bloom Reader, "Download Book" is sent once the book is in the collection.
    addBook: (bookPath, sourcePage) =>
        addBookFile(bookPath, (meta) => track(...downloadBook(meta, sourcePage ?? ""))),
    shelfPathFor: (fileName) => {
        ensureFolder(Locations.BooksFolder);
        return Path.join(Locations.BooksFolder, `${fileName}.bloomshelf`);
    },
    addShelf: addShelfFile,
};

type Running = {
    title: string;
    progress: number;
    task?: Pick<DownloadTask, "cancel">;
    cancelled: boolean;
};

/**
 * Downloads books, and shelves, from Bloom Library and tells the frontend how they go. A URL whose file ends in
 * `.bloomshelf` is saved as a shelf; the existing Bloom Reader saves every download as a .bloompub. Several may run at once, as in the existing
 * Bloom Reader, and cancelling stops them all. Each download sends `downloadProgress` as bytes arrive, then
 * `downloadDone`, `downloadFailed` or `downloadCancelled`. A download that does not finish leaves no file behind
 * (see downloadBookFile).
 */
export function createDownloadService(
    emit: EmitDownloadEvent,
    { bookPathFor, download, addBook, shelfPathFor, addShelf }: DownloadDevice = device
) {
    const running = new Set<Running>();

    const downloads = (): Downloads => {
        const all = [...running];
        return {
            titles: all.map((d) => d.title),
            progress: all.length
                ? all.reduce((sum, d) => sum + d.progress, 0) / all.length
                : 0,
        };
    };

    /**
     * Downloads a book or a shelf.
     * @param sourcePage The Bloom Library page that asked for the download, which the analytics event names.
     */
    async function start(url: string, sourcePage?: string): Promise<void> {
        const fileName = downloadFileName(url);
        if (!fileName) {
            console.warn(`[downloads] ${url} names no file.`);
            emit("downloadFailed", { downloads: downloads() });
            return;
        }
        // A book is told the page that asked for it, when that page is known.
        const [pathFor, add]: [(name: string) => string, (path: string) => Promise<BookOrShelf>] =
            isShelfDownload(url)
                ? [shelfPathFor, addShelf]
                : [bookPathFor, sourcePage ? (path) => addBook(path, sourcePage) : addBook];
        const filePath = pathFor(fileName);
        const entry: Running = {
            title: titleFromFileName(fileName),
            progress: 0,
            cancelled: false,
        };
        running.add(entry);
        emit("downloadProgress", { downloads: downloads() });

        let item: BookOrShelf | undefined;
        try {
            // Once the download ends, Cancel cannot stop this book: a finished one has its file in place.
            const finished = await download(
                url,
                filePath,
                ({ bytesWritten, totalBytes }) => {
                    // totalBytes is not positive until the server says how long the file is.
                    if (totalBytes <= 0) return;
                    const progress = Math.min(1, bytesWritten / totalBytes);
                    // The bar shows whole percents, so a smaller step is not worth a message.
                    if (Math.floor(progress * 100) === Math.floor(entry.progress * 100)) return;
                    entry.progress = progress;
                    emit("downloadProgress", { downloads: downloads() });
                },
                (task) => {
                    entry.task = task;
                    if (entry.cancelled) task.cancel();
                }
            ).finally(() => running.delete(entry));
            if (finished) item = await add(filePath);
        } catch (e) {
            if (!entry.cancelled) {
                console.warn(`[downloads] ${url} failed: ${describeError(e)}`);
            }
        }

        if (item) emit("downloadDone", { item, downloads: downloads() });
        else if (entry.cancelled) emit("downloadCancelled", { downloads: downloads() });
        else emit("downloadFailed", { downloads: downloads() });
    }

    /** Stops every download that is running. */
    function cancelAll(): void {
        for (const entry of running) {
            entry.cancelled = true;
            entry.task?.cancel();
        }
    }

    return { start, cancelAll, getDownloads: downloads };
}

export type DownloadService = ReturnType<typeof createDownloadService>;
