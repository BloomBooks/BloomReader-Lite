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
import { track } from "../analytics/analytics";
import { downloadBook } from "../analytics/events";
import { Locations } from "../constants/Locations";
import { ensureFolder } from "../util/FileUtil";
import { Path } from "../util/Path";
import { addFile } from "./addToCollection";
import { downloadBookFile } from "./downloadBook";

/** Sends the contract's `downloadsChanged` event to the frontend. */
export type EmitDownloadsChanged = (params: BackendEventParams<"downloadsChanged">) => void;

/** What the download service needs from the device. Tests give it a fake. */
export type DownloadDevice = {
    /** The path in the books folder of the file for a name from downloadFileName, with the extension given. */
    pathFor: (fileName: string, extension: ".bloompub" | ".bloomshelf") => string;
    /** Downloads the file to the path given, as downloadBookFile does. */
    download: typeof downloadBookFile;
    /** Puts the downloaded book or shelf into the collection, as addFile does. */
    add: (path: string) => Promise<{ item: BookOrShelf; meta?: BookMeta }>;
};

const device: DownloadDevice = {
    pathFor: (fileName, extension) => {
        ensureFolder(Locations.BooksFolder);
        return Path.join(Locations.BooksFolder, `${fileName}${extension}`);
    },
    download: downloadBookFile,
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
 * and as it ends. A download that does not finish leaves no file behind (see downloadBookFile).
 */
export function createDownloadService(
    emit: EmitDownloadsChanged,
    { pathFor, download, add }: DownloadDevice = device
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
        const filePath = pathFor(fileName, isShelfDownload(url) ? ".bloomshelf" : ".bloompub");
        const entry: Running = {
            title: titleFromFileName(fileName),
            progress: 0,
            cancelled: false,
        };
        running.add(entry);
        emit({ downloads: downloads() });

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
                    emit({ downloads: downloads() });
                },
                (task) => {
                    entry.task = task;
                    if (entry.cancelled) task.cancel();
                }
            ).finally(() => running.delete(entry));
            if (finished) {
                const added = await add(filePath);
                // As in the existing Bloom Reader, "Download Book" is sent once the book is in the collection.
                if (added.meta) track(...downloadBook(added.meta, sourcePage ?? ""));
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

    return { start, cancelAll, getDownloads: downloads };
}

export type DownloadService = ReturnType<typeof createDownloadService>;
