import { nameFromPath } from "@shared/util/FileUtil";
import { File } from "expo-file-system";
import { background, config } from "react-native-blob-util";
import { Locations } from "../constants/Locations";
import { ensureFolder, listEntryNames, safeUnlink } from "../util/FileUtil";
import { Path } from "../util/Path";

/** A download that the system runs, as react-native-blob-util's task for it gives it. */
export type Transfer = {
    /** Resolves once the whole file is at the path that the download was started with; rejects when it fails or is cancelled. */
    done: Promise<unknown>;
    onProgress: (callback: (written: number, total: number) => void) => void;
    /** Stops the download, and makes the system forget it. */
    cancel: () => void;
};

/** A download that the system still knows of, as react-native-blob-util's `background.list()` gives it. */
export type SystemDownload = {
    id: string;
    url: string;
    state: "running" | "paused" | "completed" | "failed";
};

/** What the book downloader needs from the device. Paths are file:// URLs. Tests give it a fake. */
export type BackgroundDownloadDevice = {
    /** Hands a download to the system, which puts the file at `path` even while the app is not running. */
    start: (id: string, url: string, path: string) => Transfer;
    /** The downloads whose outcome the app has not had yet: running ones, and ones that ended while it was not running. */
    list: () => Promise<SystemDownload[]>;
    /** Follows a download that `list` gave. */
    attach: (id: string) => Transfer;
    /** Makes the system forget a download, and stops it if it still runs. */
    forget: (id: string) => Promise<void>;
    writeText: (path: string, text: string) => void;
    /** The text of the file, or undefined when there is none. */
    readText: (path: string) => string | undefined;
    /** The names of the files and folders in the folder. */
    entryNames: (folder: string) => string[];
    ensureFolder: (folder: string) => void;
    remove: (path: string) => void;
    /** Moves the file over `to`, which it replaces. */
    move: (from: string, to: string) => Promise<void>;
};

/** react-native-blob-util takes a plain path, where Expo gives a file:// URL. */
const nativePath = (url: string) => decodeURIComponent(url.replace(/^file:\/\//, ""));

const transfer = (task: ReturnType<typeof background.attach>): Transfer => ({
    done: task,
    onProgress: (callback) => {
        task.progress({ interval: 250 }, (received, total) => callback(Number(received), Number(total)));
    },
    cancel: () => {
        task.cancel().catch((e) => console.warn("[downloads] Could not cancel a download.", e));
    },
});

const device: BackgroundDownloadDevice = {
    start: (id, url, path) =>
        transfer(config({ path: nativePath(path), background: { id } }).fetch("GET", url)),
    list: () => background.list(),
    attach: (id) => transfer(background.attach(id)),
    forget: (id) => background.forget(id),
    writeText: (path, text) => new File(path).write(text),
    readText: (path) => {
        const file = new File(path);
        return file.exists ? file.textSync() : undefined;
    },
    entryNames: listEntryNames,
    ensureFolder,
    remove: safeUnlink,
    move: (from, to) => new File(from).move(new File(to), { overwrite: true }),
};

/** What a download needs to know of the book. Of these, only `sourcePage` goes in the download's note: a later start gets the URL from the system, and the book's path from the URL. */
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
    /** Gives the download's Cancel. */
    onTaskCreated: (task: { cancel: () => void }) => void;
    /** Throws unless the downloaded file, at the path that it is given, can be read. */
    check: (downloadedPath: string) => Promise<void>;
};

/** A download that the system ran on while the app was not following it, as `resume` finds it. */
export type FoundDownload = {
    url: string;
    sourcePage?: string;
    /** Follows the download to its end, as `download` does, and puts the book at `bookPath`. */
    follow: (bookPath: string, callbacks: DownloadCallbacks) => Promise<void>;
};

/**
 * Downloads books in the system, as the existing Bloom Reader does with Android's DownloadManager: on Android
 * react-native-blob-util hands each download to the DownloadManager, and on iOS to a background URLSession. So a
 * download goes on while the app is in the background or not running, and one that ended while the app was not running
 * is found by `resume` at its next start.
 *
 * Each download has an id and a folder `bl-downloads/<id>/`, which receives the file under the book's own name (the
 * DownloadManager's notification shows that name) and holds a note, `note.json`, with the Bloom Library page that asked
 * for it, which a later start of the app has no other way to know.
 */
export function createBookDownloader(d: BackgroundDownloadDevice = device) {
    let downloadCount = 0;
    /** The ids of the downloads that this run of the app follows, so that `resume` does not follow one twice. */
    const following = new Set<string>();

    const folderPath = (id: string) => Path.join(Locations.DownloadsFolder, id);
    const notePath = (id: string) => Path.join(folderPath(id), "note.json");
    // The name stays encoded, as it is in `bookPath`.
    const stagingPath = (id: string, bookPath: string) => Path.join(folderPath(id), nameFromPath(bookPath));

    /**
     * Follows a download to its end. The book takes the place of the file at `bookPath` only once the whole book has
     * arrived and `check` has passed it. So a download that fails, is cancelled or cannot be read leaves an earlier
     * copy of the same book as it was, as a file that another app sends does (see createFileOpener). The existing Bloom
     * Reader moves the file without a check.
     */
    async function follow(
        id: string,
        task: Transfer,
        bookPath: string,
        { onProgress, onTaskCreated, check }: DownloadCallbacks
    ): Promise<void> {
        const downloadedPath = stagingPath(id, bookPath);
        try {
            task.onProgress(onProgress);
            let wasCancelled = false;
            // The cancel ends the wait here itself, in case the system's task is slow to say that it stopped.
            const cancelled = new Promise<never>((_, reject) =>
                onTaskCreated({
                    cancel: () => {
                        wasCancelled = true;
                        task.cancel();
                        reject(new Error("Cancelled"));
                    },
                })
            );
            // Rejects when the server answers with an error status, the connection fails, or the download is cancelled.
            await Promise.race([task.done, cancelled]);
            await check(downloadedPath);
            // A cancel while the check ran comes after the download has settled, so only this stops the move.
            if (wasCancelled) throw new Error("Cancelled");
            await d.move(downloadedPath, bookPath);
        } finally {
            following.delete(id);
            d.remove(folderPath(id));
        }
    }

    /** Downloads a book in the system, and puts it at `request.bookPath` (see `follow`). */
    async function download(request: DownloadRequest, callbacks: DownloadCallbacks): Promise<void> {
        const id = `bl-${Date.now()}-${++downloadCount}`;
        following.add(id);
        d.ensureFolder(folderPath(id));
        d.writeText(notePath(id), JSON.stringify({ sourcePage: request.sourcePage }));
        const task = d.start(id, request.url, stagingPath(id, request.bookPath));
        return follow(id, task, request.bookPath, callbacks);
    }

    /**
     * The downloads that the system still runs, or that ended while the app was not following them, but not one that
     * this run of the app already follows. It forgets those that failed, as the existing Bloom Reader ignores them. It
     * deletes everything else in the downloads folder, which a download left that will not end.
     */
    async function resume(): Promise<FoundDownload[]> {
        d.ensureFolder(Locations.DownloadsFolder);
        const toFollow: SystemDownload[] = [];
        for (const download of await d.list()) {
            if (following.has(download.id)) continue;
            if (download.state !== "failed") {
                toFollow.push(download);
                continue;
            }
            console.warn(`[downloads] A download (${download.id}) failed while the app was not running.`);
            d.forget(download.id).catch((e) => console.warn(`[downloads] Could not forget ${download.id}.`, e));
        }
        // Claimed before anything else can run, so that a second call does not follow these too.
        for (const { id } of toFollow) following.add(id);
        for (const name of d.entryNames(Locations.DownloadsFolder)) {
            if (!following.has(name)) d.remove(Path.join(Locations.DownloadsFolder, encodeURIComponent(name)));
        }
        return toFollow.map(({ id, url }) => {
            let sourcePage: string | undefined;
            try {
                sourcePage = JSON.parse(d.readText(notePath(id)) ?? "{}").sourcePage;
            } catch {
                console.warn(`[downloads] The note of ${id} cannot be read.`);
            }
            return {
                url,
                sourcePage,
                follow: (bookPath, callbacks) => follow(id, d.attach(id), bookPath, callbacks),
            };
        });
    }

    return { download, resume };
}

export type BookDownloader = ReturnType<typeof createBookDownloader>;
