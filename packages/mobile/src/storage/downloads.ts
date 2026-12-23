import {
    downloadFileName,
    isShelfDownload,
    titleFromFileName,
} from "bloom-reader-shared/books/downloadNames";
import type { BackendEventParams, DownloadChange, Downloads } from "bloom-reader-shared/bridge/contract";
import { describeError } from "bloom-reader-shared/bridge/envelope";
import type { BookMeta } from "bloom-reader-shared/books/bookMeta";
import type { BookOrShelf } from "bloom-reader-shared/models/BookOrShelf";
import type { KeyValueStorage } from "bloom-reader-shared/util/keyValueStorage";
import { serialQueue } from "bloom-reader-shared/util/serialQueue";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { trackWithLocation } from "../analytics/analytics";
import { downloadBook } from "../analytics/events";
import { Locations } from "../constants/Locations";
import { ensureFolder, newCacheFolder, safeUnlink } from "../util/FileUtil";
import { Path } from "../util/Path";
import { addFile } from "./addToCollection";
import { checkBookFile, checkShelfFile } from "./BookStorage";
import { fileIn } from "../util/Path";
import { BookDownloader, BookTransfer, createBookDownloader, DownloadCallbacks } from "./downloadBook";

/** Sends the contract's events about downloads to the frontend. */
export type DownloadEvents = {
    /** Sends `downloadsChanged`. */
    changed: (params: BackendEventParams<"downloadsChanged">) => void;
    /** Sends `downloadsEnded`. */
    ended: () => void;
};

/** What the download service needs from the device. Tests give it a fake. */
export type DownloadDevice = {
    /**
     * The path in the books folder of the file for a name from downloadFileName, with the extension given. The name is
     * decoded, and may hold any character, `%` and `#` among them; the path encodes it.
     */
    pathFor: (fileName: string, extension: ".bloompub" | ".bloomshelf") => string;
    /** Downloads the file to the path given, in the system (see createBookDownloader). */
    download: BookDownloader["download"];
    /** The downloads that the system ran on, or that failed, while the app was not following them (see createBookDownloader). */
    findDownloads: BookDownloader["findDownloads"];
    /** Throws unless the downloaded file is a book, or a shelf, that the app can read. */
    check: (path: string, kind: "book" | "shelf") => Promise<void>;
    /** Puts the downloaded book or shelf into the collection, as addFile does. */
    add: (path: string) => Promise<{ item: BookOrShelf; meta?: BookMeta }>;
    /** Where ENDED_DOWNLOADS_KEY is kept, so that it outlives the app's process. */
    storage: KeyValueStorage;
};

/**
 * The key under which the app keeps the downloads that ended and that the page has not taken, as a list of
 * StoredEnd in JSON.
 */
export const ENDED_DOWNLOADS_KEY = "bloomreader.endedDownloads";

/** A download that ended. The URL says where its file is, as `targetFor` works it out, also after iOS moved the app's folder. */
type StoredEnd = { url: string; failed?: true };

const bookDownloader = createBookDownloader();

const device: DownloadDevice = {
    pathFor: (fileName, extension) => {
        ensureFolder(Locations.BooksFolder);
        return fileIn(Locations.BooksFolder, `${fileName}${extension}`);
    },
    download: bookDownloader.download,
    findDownloads: bookDownloader.findDownloads,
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
    storage: AsyncStorage,
};

type Running = {
    title: string;
    progress: number;
    transfer?: BookTransfer;
    cancelled: boolean;
};

/** Where a download goes, and what the progress bar calls it. */
type Target = { title: string; kind: "book" | "shelf"; filePath: string };

/**
 * Downloads books, and shelves, from Bloom Library and tells the frontend how they go. A URL whose file ends in
 * `.bloomshelf` is saved as a shelf; the existing Bloom Reader saves every download as a .bloompub. Several may run at
 * once, as in the existing Bloom Reader, and cancelling stops them all. Each download sends `downloadsChanged` as it
 * starts, as bytes arrive and as it ends. A download that does not finish, or that is not a book or shelf that the app
 * can read, leaves no file behind and any earlier copy as it was (see createBookDownloader). The system runs each
 * download, so it goes on while the app is not running, and `resume` follows it again.
 *
 * The end of a download that added a book or failed waits until the page takes it (see `take`), because a page that is
 * not loaded, such as while the app starts, hears nothing. It also waits while the app is in the background, where the
 * user would not see what the page shows, and it is kept in storage, because the system may end the app there: iOS
 * runs the app for a moment to hand it a finished download.
 */
export function createDownloadService(
    events: DownloadEvents,
    { pathFor, download, findDownloads, check, add, storage }: DownloadDevice = device
) {
    const running = new Set<Running>();
    /** The downloads that ended with a book added, or failed, that the page has not taken, oldest first. */
    const ended: { change: DownloadChange; stored: StoredEnd }[] = [];
    /** The downloads that are to be in `ended` once their book or shelf, whose file is in place, has been added. */
    const adding = new Set<StoredEnd>();
    let inBackground = false;
    // One at a time, so that the last write holds what ended last, and the first follows the reading of the last run's.
    const storageInTurn = serialQueue();

    /** Tells the page of the downloads as they are, which it hears only while it is loaded. */
    function changed(): void {
        events.changed({ downloads: downloads() });
    }

    /** Keeps the end of a download until the page takes it, and tells the page that it waits. */
    function end(url: string, item: BookOrShelf | undefined): void {
        ended.push(
            item
                ? { change: { downloads: downloads(), added: item }, stored: { url } }
                : { change: { downloads: downloads(), failed: true }, stored: { url, failed: true } }
        );
        void storeEnded();
        if (!inBackground) events.ended();
    }

    /** Stores the downloads that ended, and those whose book is being added, for the app's next start. */
    const storeEnded = () =>
        storageInTurn(() =>
            storage.setItem(ENDED_DOWNLOADS_KEY, JSON.stringify([...ended.map(({ stored }) => stored), ...adding]))
        ).catch((e) => console.warn("[downloads] Could not store the downloads that ended.", e));

    /**
     * Ends again the downloads that ended in an earlier run of the app and that no page took. Each book or shelf is
     * added again, which gives it as the page needs it, and finishes one that the system ended the app in the middle of.
     */
    async function endStored(): Promise<void> {
        const stored = await storageInTurn(async () => {
            const text = await storage.getItem(ENDED_DOWNLOADS_KEY);
            const ends: StoredEnd[] = text ? JSON.parse(text) : [];
            // Before the next write, which would otherwise leave them out.
            ends.forEach((one) => adding.add(one));
            return ends;
        });
        for (const one of stored) {
            const target = one.failed ? undefined : targetFor(one.url);
            const added = target && (await add(target.filePath).catch(() => undefined));
            adding.delete(one);
            end(one.url, added?.item);
        }
    }

    const downloads = (): Downloads => {
        const all = [...running];
        return {
            titles: all.map((d) => d.title),
            progress: all.length
                ? all.reduce((sum, d) => sum + d.progress, 0) / all.length
                : 0,
        };
    };

    /** Where a download from the URL goes, or undefined when the URL names no file. */
    const targetFor = (url: string): Target | undefined => {
        const fileName = downloadFileName(url);
        if (!fileName) return undefined;
        const kind = isShelfDownload(url) ? "shelf" : "book";
        return {
            title: titleFromFileName(fileName),
            kind,
            filePath: pathFor(fileName, kind === "shelf" ? ".bloomshelf" : ".bloompub"),
        };
    };

    /**
     * Shows a download in the progress bar until it ends, then adds its book or shelf and tells the frontend.
     * @param run Runs the download with the callbacks given, and puts the file at the target's path.
     */
    async function showAndAdd(
        url: string,
        { title, kind, filePath }: Target,
        sourcePage: string | undefined,
        run: (callbacks: DownloadCallbacks) => BookTransfer
    ): Promise<void> {
        const entry: Running = { title, progress: 0, cancelled: false };
        running.add(entry);
        changed();

        let item: BookOrShelf | undefined;
        const arrived: StoredEnd = { url };
        try {
            // Cancel stops this book until its check ends; once the book has its file in place, it is added.
            let ran: Promise<void>;
            try {
                entry.transfer = run({
                    onProgress: (written, total) => {
                        if (total <= 0) return;
                        const progress = Math.min(1, written / total);
                        // The bar shows whole percents, so a smaller step is not worth a message.
                        if (Math.floor(progress * 100) === Math.floor(entry.progress * 100)) return;
                        entry.progress = progress;
                        changed();
                    },
                    check: (downloadedPath) => check(downloadedPath, kind),
                });
                ran = entry.transfer.done;
            } catch (e) {
                // A device that throws at once, before it gives a transfer, still takes the download off the bar.
                ran = Promise.reject(e);
            }
            // Off the bar as soon as it settles, so that when Cancel stops several, each end shows none still running.
            await ran.finally(() => running.delete(entry));
            adding.add(arrived);
            void storeEnded();
            const added = await add(filePath);
            // As in the existing Bloom Reader, "Download Book" is sent once the book is in the collection.
            if (added.meta) trackWithLocation(...downloadBook(added.meta, sourcePage ?? ""));
            item = added.item;
        } catch (e) {
            if (!entry.cancelled) {
                console.warn(`[downloads] ${url} failed: ${describeError(e)}`);
            }
        }

        adding.delete(arrived);
        if (item || !entry.cancelled) end(url, item);
        else changed();
    }

    /**
     * Downloads a book or a shelf.
     * @param sourcePage The Bloom Library page that asked for the download, which the analytics event names.
     */
    async function start(url: string, sourcePage?: string): Promise<void> {
        const target = targetFor(url);
        if (!target) {
            console.warn(`[downloads] ${url} names no file.`);
            end(url, undefined);
            return;
        }
        await showAndAdd(url, target, sourcePage, (callbacks) =>
            download({ url, bookPath: target.filePath, sourcePage }, callbacks)
        );
    }

    /**
     * Follows the downloads that the system ran on while the app was not running, which the native host asks for as it
     * starts: one that still runs shows in the progress bar, one that ended is added now, and one that failed says so.
     * A download that this run of the app already follows is not followed twice.
     */
    async function resume(): Promise<void> {
        await endStored().catch((e) => console.warn("[downloads] Could not read the downloads that ended.", e));
        for (const found of await findDownloads()) {
            const target = targetFor(found.url);
            if (!target) {
                // start() hands the system no download whose URL names no file, so this one is a stray.
                found.discard();
                continue;
            }
            void showAndAdd(found.url, target, found.sourcePage, (callbacks) =>
                found.follow(target.filePath, callbacks)
            );
        }
    }

    /**
     * Each download that ended since the page last took them, then the downloads as they are (see the contract's
     * `takeDownloads`). While the app is in the background, it gives none that ended, and keeps them.
     */
    function take(): DownloadChange[] {
        const taken = inBackground ? [] : ended.splice(0);
        if (taken.length) void storeEnded();
        return [...taken.map(({ change }) => change), { downloads: downloads() }];
    }

    /** The app went to the background, or came back, when the page hears of the downloads that ended meanwhile. */
    function setInBackground(background: boolean): void {
        inBackground = background;
        if (!background && ended.length) events.ended();
    }

    /** Stops every download that is running. */
    function cancelAll(): void {
        for (const entry of running) {
            entry.cancelled = true;
            entry.transfer?.cancel();
        }
    }

    return { start, resume, take, setInBackground, cancelAll };
}

export type DownloadService = ReturnType<typeof createDownloadService>;
