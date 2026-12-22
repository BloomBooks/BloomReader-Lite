import {
    downloadFileName,
    isShelfDownload,
    titleFromFileName,
} from "@shared/books/downloadNames";
import type { BackendEventParams, Downloads } from "@shared/bridge/contract";
import { describeError } from "@shared/bridge/envelope";
import type { BookMeta } from "@shared/books/bookMeta";
import type { BookOrShelf } from "@shared/models/BookOrShelf";
import type { DownloadTask } from "expo-file-system";
import { trackWithLocation } from "../analytics/analytics";
import { downloadBook } from "../analytics/events";
import { Locations } from "../constants/Locations";
import { ensureFolder, newCacheFolder, safeUnlink } from "../util/FileUtil";
import { Path } from "../util/Path";
import { addFile } from "./addToCollection";
import { checkBookFile, checkShelfFile } from "./BookStorage";
import { fileIn } from "./openFiles";
import { downloadBookFile } from "./downloadBook";

/** Sends the contract's `downloadsChanged` event to the frontend. */
export type EmitDownloadsChanged = (params: BackendEventParams<"downloadsChanged">) => void;

/** What the download service needs from the device. Tests give it a fake. */
export type DownloadDevice = {
    /**
     * The path in the books folder of the file for a name from downloadFileName, with the extension given. The name is
     * decoded, and may hold any character, `%` and `#` among them; the path encodes it.
     */
    pathFor: (fileName: string, extension: ".bloompub" | ".bloomshelf") => string;
    /** Downloads the file to the path given, as downloadBookFile does. */
    download: typeof downloadBookFile;
    /** Throws unless the downloaded file is a book, or a shelf, that the app can read. */
    check: (path: string, kind: "book" | "shelf") => Promise<void>;
    /** Puts the downloaded book or shelf into the collection, as addFile does. */
    add: (path: string) => Promise<{ item: BookOrShelf; meta?: BookMeta }>;
};

const device: DownloadDevice = {
    pathFor: (fileName, extension) => {
        ensureFolder(Locations.BooksFolder);
        return fileIn(Locations.BooksFolder, `${fileName}${extension}`);
    },
    download: downloadBookFile,
    check: async (path, kind) => {
        if (kind === "shelf") return checkShelfFile(path);
        const folder = newCacheFolder("download-check");
        try {
            await checkBookFile(path, Path.join(folder, "unzipped/"));
        } finally {
            safeUnlink(folder);
        }
    },
    add: addFile,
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
 * Bloom Reader, and cancelling stops them all. Each download sends `downloadsChanged` as it starts, as bytes arrive
 * and as it ends. A download that does not finish, or that is not a book or shelf that the app can read, leaves no file
 * behind and any earlier copy as it was (see downloadBookFile).
 */
export function createDownloadService(
    emit: EmitDownloadsChanged,
    { pathFor, download, check, add }: DownloadDevice = device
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
            emit({ downloads: downloads(), failed: true });
            return;
        }
        const kind = isShelfDownload(url) ? "shelf" : "book";
        const filePath = pathFor(fileName, kind === "shelf" ? ".bloomshelf" : ".bloompub");
        const entry: Running = {
            title: titleFromFileName(fileName),
            progress: 0,
            cancelled: false,
        };
        running.add(entry);
        emit({ downloads: downloads() });

        let item: BookOrShelf | undefined;
        try {
            // Cancel stops this book until its check ends; once the book has its file in place, it is added.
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
                    emit({ downloads: downloads() });
                },
                (task) => {
                    entry.task = task;
                    if (entry.cancelled) task.cancel();
                },
                (downloadedPath) => check(downloadedPath, kind)
            ).finally(() => running.delete(entry));
            if (finished) {
                const added = await add(filePath);
                // As in the existing Bloom Reader, "Download Book" is sent once the book is in the collection.
                if (added.meta) trackWithLocation(...downloadBook(added.meta, sourcePage ?? ""));
                item = added.item;
            }
        } catch (e) {
            if (!entry.cancelled) {
                console.warn(`[downloads] ${url} failed: ${describeError(e)}`);
            }
        }

        if (item) emit({ downloads: downloads(), added: item });
        else if (entry.cancelled) emit({ downloads: downloads() });
        else emit({ downloads: downloads(), failed: true });
    }

    /** Stops every download that is running. */
    function cancelAll(): void {
        for (const entry of running) {
            entry.cancelled = true;
            entry.task?.cancel();
        }
    }

    return { start, cancelAll };
}

export type DownloadService = ReturnType<typeof createDownloadService>;
