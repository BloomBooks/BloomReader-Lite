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
    // Synchronous, so that the note is on disk before the download goes on: a later start of the app relies on it.
    writeText: (path, text) => new File(path).writeSync(text),
    readText: (path) => {
        const file = new File(path);
        return file.exists ? file.textSync() : undefined;
    },
    entryNames: listEntryNames,
    ensureFolder,
    remove: safeUnlink,
    move: (from, to) => new File(from).move(new File(to), { overwrite: true }),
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
 * What a later start of the app needs to know of a download: the Bloom Library page that asked for it, which it has no
 * other way to know, and whether the whole file has arrived. The system forgets a download as soon as it hands the app
 * the file, so a file that arrived but was not yet put in place when the app stopped is known only by its note.
 */
type Note = { url: string; sourcePage?: string; arrived?: true };

/** A transfer that has already ended as `done` says. */
const settled = (done: Promise<unknown>): Transfer => ({ done, onProgress: () => {}, cancel: () => {} });

/** A transfer whose file is already all there. */
const arrived = settled(Promise.resolve());

/**
 * Downloads books in the system, as the existing Bloom Reader does with Android's DownloadManager: on Android
 * react-native-blob-util hands each download to the DownloadManager, and on iOS to a background URLSession. So a
 * download goes on while the app is in the background or not running, and one that ended while the app was not running
 * is found by `resume` at its next start.
 *
 * Each download has an id and a folder `bl-downloads/<id>/`, which receives the file under the book's own name (the
 * DownloadManager's notification shows that name) and holds a note, `note.json` (see `Note`).
 */
export function createBookDownloader(d: BackgroundDownloadDevice = device) {
    let downloadCount = 0;
    /** The ids of the downloads that this run of the app follows, so that `resume` does not follow one twice. */
    const following = new Set<string>();

    const folderPath = (id: string) => Path.join(Locations.DownloadsFolder, id);
    const notePath = (id: string) => Path.join(folderPath(id), "note.json");
    // The name stays encoded, as it is in `bookPath`.
    const stagingPath = (id: string, bookPath: string) => Path.join(folderPath(id), nameFromPath(bookPath));
    const writeNote = (id: string, note: Note) => d.writeText(notePath(id), JSON.stringify(note));
    const readNote = (id: string): Partial<Note> | undefined => {
        try {
            const text = d.readText(notePath(id));
            return text === undefined ? undefined : JSON.parse(text);
        } catch {
            console.warn(`[downloads] The note of ${id} cannot be read.`);
            return undefined;
        }
    };

    /**
     * Follows a download to its end. The book takes the place of the file at `bookPath` only once the whole book has
     * arrived and `check` has passed it. So a download that fails, is cancelled or cannot be read leaves an earlier
     * copy of the same book as it was, as a file that another app sends does (see createFileOpener). The existing Bloom
     * Reader moves the file without a check. Whatever happens, the download's folder goes once it ends.
     * @param start Starts the download, or attaches to it, and gives its transfer.
     */
    async function follow(
        id: string,
        note: Note,
        start: () => Transfer,
        bookPath: string,
        { onProgress, onTaskCreated, check }: DownloadCallbacks
    ): Promise<void> {
        const downloadedPath = stagingPath(id, bookPath);
        try {
            const task = start();
            task.onProgress(onProgress);
            let wasCancelled = false;
            // The cancel ends the wait here itself, in case the system's task is slow to say that it stopped.
            const cancelled = new Promise<never>((_, reject) =>
                onTaskCreated({
                    cancel: () => {
                        wasCancelled = true;
                        // Without its note, a download that the app stops before it has ended is not found again.
                        d.remove(notePath(id));
                        task.cancel();
                        reject(new Error("Cancelled"));
                    },
                })
            );
            // Rejects when the server answers with an error status, the connection fails, or the download is cancelled.
            await Promise.race([task.done, cancelled]);
            writeNote(id, { ...note, arrived: true });
            await check(downloadedPath);
            // A cancel while the check ran comes after the download has settled, so only this stops the move.
            if (wasCancelled) throw new Error("Cancelled");
            await d.move(downloadedPath, bookPath);
        } finally {
            following.delete(id);
            d.remove(folderPath(id));
        }
    }

    /** The transfer of a download that failed while the app was not following it, which the system then forgets. */
    function failedWhileAway(id: string): Transfer {
        d.forget(id).catch((e) => console.warn(`[downloads] Could not forget ${id}.`, e));
        return settled(Promise.reject(new Error("The download failed while the app was not running.")));
    }

    /** Downloads a book in the system, and puts it at `request.bookPath` (see `follow`). */
    async function download(request: DownloadRequest, callbacks: DownloadCallbacks): Promise<void> {
        const id = `bl-${Date.now()}-${++downloadCount}`;
        following.add(id);
        const note: Note = { url: request.url, sourcePage: request.sourcePage };
        return follow(
            id,
            note,
            () => {
                d.ensureFolder(folderPath(id));
                writeNote(id, note);
                return d.start(id, request.url, stagingPath(id, request.bookPath));
            },
            request.bookPath,
            callbacks
        );
    }

    /**
     * The downloads that the system still runs, or that ended while the app was not following them, and the files that
     * arrived whole but were not put in place before the app stopped; but not one that this run of the app already
     * follows. One that failed meanwhile ends in failure as it is followed, and the system forgets it; the existing Bloom
     * Reader ignores such a download. It deletes everything else in the downloads folder, which a download left that
     * will not end.
     */
    async function resume(): Promise<FoundDownload[]> {
        d.ensureFolder(Locations.DownloadsFolder);
        const found: FoundDownload[] = [];
        // Each is claimed as it is found, before anything else can run, so that a second call does not follow it too.
        const claim = (id: string, note: Note, start: () => Transfer) => {
            following.add(id);
            found.push({
                url: note.url,
                sourcePage: note.sourcePage,
                follow: (bookPath, callbacks) => follow(id, note, start, bookPath, callbacks),
            });
        };
        for (const { id, url, state } of await d.list()) {
            if (following.has(id)) continue;
            claim(id, { url, sourcePage: readNote(id)?.sourcePage }, () =>
                state === "failed" ? failedWhileAway(id) : d.attach(id)
            );
        }
        for (const name of d.entryNames(Locations.DownloadsFolder)) {
            if (following.has(name)) continue;
            // Only a download whose whole file arrived has `arrived` in its note, so a failed one never does.
            const note = readNote(name);
            if (note?.arrived && note.url) claim(name, { ...note, url: note.url }, () => arrived);
            else d.remove(Path.join(Locations.DownloadsFolder, encodeURIComponent(name)));
        }
        return found;
    }

    return { download, resume };
}

export type BookDownloader = ReturnType<typeof createBookDownloader>;
