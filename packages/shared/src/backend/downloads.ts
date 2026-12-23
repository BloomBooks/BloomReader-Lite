import type { BookMeta } from "../books/bookMeta";
import { downloadFileName, isShelfDownload, titleFromFileName } from "../books/downloadNames";
import type { BackendEventParams, DownloadChange, Downloads } from "../bridge/contract";
import { describeError } from "../bridge/envelope";
import type { BookOrShelf } from "../models/BookOrShelf";
import type { KeyValueStorage } from "../util/keyValueStorage";
import { serialQueue } from "../util/serialQueue";

/** Sends the contract's events about downloads to the frontend. */
export type DownloadEvents = {
    /** Sends `downloadsChanged`. */
    changed: (params: BackendEventParams<"downloadsChanged">) => void;
    /** Sends `downloadsEnded`. */
    ended: () => void;
};

/** What a download needs to know of the book. A later start of the app works out the book's path from the URL. */
export type DownloadRequest = {
    url: string;
    /** Where the book goes once it has arrived and passed its check. */
    bookPath: string;
    /** The Bloom Library page that asked for the download, which the analytics event names. */
    sourcePage?: string;
};

/** The callbacks of one download. */
export type DownloadCallbacks = {
    /** `total` is not positive until the server says how long the file is. */
    onProgress: (written: number, total: number) => void;
    /** Throws unless the downloaded file, at the path that it is given, can be read. */
    check: (downloadedPath: string) => Promise<void>;
};

/** A download that the app follows. */
export type BookTransfer = {
    /** Resolves once the book is in place; rejects when the download fails, is cancelled or cannot be read. */
    done: Promise<void>;
    /** Stops the download, and makes the system forget it. */
    cancel: () => void;
};

/**
 * A download that runs already: one that the system ran on while the app was not following it, as `findDownloads` finds
 * it, or one that the desktop's browser view started.
 */
export type FoundDownload = {
    url: string;
    sourcePage?: string;
    /** Follows the download to its end, as `download` does, and puts the book at `bookPath`. */
    follow: (bookPath: string, callbacks: DownloadCallbacks) => BookTransfer;
    /** Stops the download, makes the system forget it, and deletes what it left, without following it. */
    discard: () => void;
};

/** Runs downloads on the device. */
export type Downloader = {
    /** Downloads the book, and puts it at `request.bookPath` once it has arrived and passed its check. */
    download: (request: DownloadRequest, callbacks: DownloadCallbacks) => BookTransfer;
    /** The downloads that the system ran on, or that failed, while the app was not following them. */
    findDownloads: () => Promise<FoundDownload[]>;
};

/** What following downloads needs from the device. Tests give it a fake. */
export type FollowDevice = {
    /**
     * The path in the books folder of the file for a name from downloadFileName, with the extension given. The name is
     * decoded, and may hold any character, `%` and `#` among them; the path encodes it.
     */
    pathFor: (fileName: string, extension: ".bloompub" | ".bloomshelf") => string;
    /** Throws unless the downloaded file is a book, or a shelf, that the app can read. */
    check: (path: string, kind: "book" | "shelf") => Promise<void>;
    /** Puts the downloaded book or shelf into the collection, as addFile does. */
    add: (path: string) => Promise<{ item: BookOrShelf; meta?: BookMeta }>;
    /** Counts a book that a download added, for the analytics. `sourcePage` is "" when it is not known. */
    track: (meta: BookMeta, sourcePage: string) => void;
    /**
     * Where ENDED_DOWNLOADS_KEY is kept, so that it outlives the app's process. A device whose downloads stop with the
     * app, as the desktop's do, has none.
     */
    storage?: KeyValueStorage;
};

/**
 * The key under which the app keeps the downloads that ended and that the page has not taken, as a list of
 * StoredEnd in JSON.
 */
export const ENDED_DOWNLOADS_KEY = "bloomreader.endedDownloads";

/** A download that ended. The URL says where its file is, as `targetFor` works it out, also after iOS moved the app's folder. */
type StoredEnd = { url: string; failed?: boolean };

/** What the download service needs from the device. */
export type DownloadDevice = FollowDevice & Downloader;

type Running = {
    title: string;
    progress: number;
    transfer?: BookTransfer;
    cancelled: boolean;
};

/** Where a download goes, and what the progress bar calls it. */
type Target = { title: string; kind: "book" | "shelf"; filePath: string };

/**
 * Follows the downloads of books, and shelves, from Bloom Library and tells the frontend how they go. A URL whose file ends in
 * `.bloomshelf` is saved as a shelf; the existing Bloom Reader saves every download as a .bloompub. Several may run at
 * once, as in the existing Bloom Reader, and cancelling stops them all. Each download sends `downloadsChanged` as it
 * starts, as bytes arrive and as it ends. A download that does not finish, or that is not a book or shelf that the app
 * can read, leaves no file behind and any earlier copy as it was.
 *
 * The end of a download that added a book or failed waits until the page takes it (see `take`), because a page that is
 * not loaded, such as while the app starts, hears nothing. It also waits while the app is in the background, where the
 * user would not see what the page shows, and it is kept in the device's storage, because the system may end the app
 * there: iOS runs the app for a moment to hand it a finished download.
 */
export function createDownloadFollower(events: DownloadEvents, { pathFor, check, add, track, storage }: FollowDevice) {
    const running = new Set<Running>();
    /** The downloads that ended with a book added, or failed, that the page has not taken, oldest first. */
    const ended: { url: string; change: DownloadChange }[] = [];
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
        const now = { downloads: downloads() };
        ended.push({ url, change: item ? { ...now, added: item } : { ...now, failed: true } });
        storeEnded();
        if (!inBackground) events.ended();
    }

    /** Stores the downloads that ended, and those whose book is being added, for the app's next start. */
    function storeEnded(): void {
        if (!storage) return;
        storageInTurn(() => {
            const ends: StoredEnd[] = ended.map(({ url, change }) => ({ url, failed: change.failed }));
            return storage.setItem(ENDED_DOWNLOADS_KEY, JSON.stringify([...ends, ...adding]));
        }).catch((e) => console.warn("[downloads] Could not store the downloads that ended.", e));
    }

    /**
     * Ends again the downloads that ended in an earlier run of the app and that no page took. Each book or shelf is
     * added again, which gives it as the page needs it, and finishes one that the system ended the app in the middle of.
     */
    async function endStored(): Promise<void> {
        const stored = await storageInTurn(async () => {
            const text = await storage?.getItem(ENDED_DOWNLOADS_KEY);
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
            storeEnded();
            const added = await add(filePath);
            // As in the existing Bloom Reader, "Download Book" is sent once the book is in the collection.
            if (added.meta) track(added.meta, sourcePage ?? "");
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

    /** Whether the URL names a file, which a download needs. */
    const namesFile = (url: string) => !!downloadFileName(url);

    /** Follows a download to its end. One whose URL names no file is stopped, and counts as failed. */
    async function follow(found: FoundDownload): Promise<void> {
        const target = targetFor(found.url);
        if (!target) {
            console.warn(`[downloads] ${found.url} names no file.`);
            found.discard();
            end(found.url, undefined);
            return;
        }
        await showAndAdd(found.url, target, found.sourcePage, (callbacks) => found.follow(target.filePath, callbacks));
    }

    /**
     * Each download that ended since the page last took them, then the downloads as they are (see the contract's
     * `takeDownloads`). While the app is in the background, it gives none that ended, and keeps them.
     */
    function take(): DownloadChange[] {
        const taken = inBackground ? [] : ended.splice(0);
        if (taken.length) storeEnded();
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

    return { namesFile, follow, endStored, take, setInBackground, cancelAll };
}

/**
 * Downloads books, and shelves, from Bloom Library, and follows them (see createDownloadFollower). The system runs each
 * download, so it goes on while the app is not running, and `resume` follows it again.
 */
export function createDownloadService(events: DownloadEvents, device: DownloadDevice) {
    const { namesFile, follow, endStored, take, setInBackground, cancelAll } = createDownloadFollower(events, device);

    /**
     * Downloads a book or a shelf.
     * @param sourcePage The Bloom Library page that asked for the download, which the analytics event names.
     */
    const start = (url: string, sourcePage?: string): Promise<void> =>
        follow({
            url,
            sourcePage,
            follow: (bookPath, callbacks) => device.download({ url, bookPath, sourcePage }, callbacks),
            // It has not started.
            discard: () => {},
        });

    /**
     * Follows the downloads that the system ran on while the app was not running, which the native host asks for as it
     * starts: one that still runs shows in the progress bar, one that ended is added now, and one that failed says so.
     * A download that this run of the app already follows is not followed twice.
     */
    async function resume(): Promise<void> {
        await endStored().catch((e) => console.warn("[downloads] Could not read the downloads that ended.", e));
        for (const found of await device.findDownloads()) {
            if (namesFile(found.url)) void follow(found);
            // start() hands the system no download whose URL names no file, so this one is a stray.
            else found.discard();
        }
    }

    return { start, resume, take, setInBackground, cancelAll };
}

export type DownloadService = ReturnType<typeof createDownloadService>;
