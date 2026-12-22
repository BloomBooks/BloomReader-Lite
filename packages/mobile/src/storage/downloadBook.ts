import { nameFromPath } from "bloom-reader-shared/util/FileUtil";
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
};

/** What the book downloader needs from the device. Paths are file:// URLs. Tests give it a fake. */
export type BackgroundDownloadDevice = {
    /** Hands a download to the system, which puts the file at `path` even while the app is not running. */
    start: (id: string, url: string, path: string) => Transfer;
    /** The downloads whose outcome the app has not had yet: running ones, and ones that ended while it was not running. */
    list: () => Promise<SystemDownload[]>;
    /** Follows a download that `list` gave; one that has ended gives its outcome at once, and the system forgets it. */
    attach: (id: string) => Transfer;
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

/** A download that the system ran on while the app was not following it, as `findDownloads` finds it. */
export type FoundDownload = {
    url: string;
    sourcePage?: string;
    /** Follows the download to its end, as `download` does, and puts the book at `bookPath`. */
    follow: (bookPath: string, callbacks: DownloadCallbacks) => BookTransfer;
    /** Stops the download, makes the system forget it, and deletes what it left, without following it. */
    discard: () => void;
};

/**
 * What a later start of the app needs to know of a download: its URL, and the Bloom Library page that asked for it,
 * which it has no other way to know. The system forgets a download as soon as it hands the app the file, so a file
 * that arrived but was not yet put in place when the app stopped is known only by its folder. `checks` counts the
 * checks of the book that began, so that a book whose check stopped the app is not checked again at every start.
 */
type Note = { url: string; sourcePage?: string; checks?: number };

/**
 * How many checks of a downloaded book may begin. A check that the app's stopping cut off, such as by a swipe away
 * while a large book is unzipped, runs once more at the next start; a book whose second check was cut off too fails
 * without a third, because the check itself may be what stops the app.
 */
const MAX_CHECKS = 2;

/** The transfer of a book whose check the app's stopping cut off MAX_CHECKS times: it fails at once. */
const checkCutOffTwice = (): Transfer => {
    const done = Promise.reject(new Error("The app stopped each time that it checked the book."));
    done.catch(() => {});
    return { done, onProgress: () => {}, cancel: () => {} };
};

/** The name of a download's note in its folder. */
const NOTE_NAME = "note.json";

/** A transfer whose file is already all there. */
const arrived: Transfer = { done: Promise.resolve(), onProgress: () => {}, cancel: () => {} };

/**
 * Downloads books in the system, as the existing Bloom Reader does with Android's DownloadManager: on Android
 * react-native-blob-util hands each download to the DownloadManager, and on iOS to a background URLSession. So a
 * download goes on while the app is in the background or not running, and one that ended while the app was not running
 * is found by `findDownloads` at its next start.
 *
 * Each download has an id and a folder `bl-downloads/<id>/`, which receives the file under the book's own name (the
 * DownloadManager's notification shows that name) and holds a note, `note.json` (see `Note`).
 */
export function createBookDownloader(d: BackgroundDownloadDevice = device) {
    let downloadCount = 0;
    /** The ids of the downloads that this run of the app follows, so that `findDownloads` does not give one twice. */
    const following = new Set<string>();

    const folderPath = (id: string) => Path.join(Locations.DownloadsFolder, id);
    const notePath = (id: string) => Path.join(folderPath(id), NOTE_NAME);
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
    function transferBook(
        id: string,
        start: () => Transfer,
        bookPath: string,
        { onProgress, check }: DownloadCallbacks
    ): BookTransfer {
        let task: Transfer | undefined;
        let rejectCancelled!: (reason: Error) => void;
        // The cancel ends the waits below itself, in case the system's task is slow to say that it stopped, and at once
        // while the book is checked, which takes seconds for a large book. A check left running fails harmlessly once
        // the download's folder is gone.
        const cancelled = new Promise<never>((_, reject) => (rejectCancelled = reject));
        cancelled.catch(() => {});
        // It runs at once up to its first wait, so the task is there for Cancel as soon as this returns.
        const done = (async () => {
            const downloadedPath = stagingPath(id, bookPath);
            try {
                task = start();
                task.onProgress(onProgress);
                // Rejects when the connection fails, the download is cancelled, or (on Android only) the server
                // answers with an error status. On iOS the body of such an answer arrives as the file, and only the
                // check refuses it.
                await Promise.race([task.done, cancelled]);
                const note = readNote(id);
                if (note) d.writeText(notePath(id), JSON.stringify({ ...note, checks: (note.checks ?? 0) + 1 }));
                // Cancelled first, so that a cancel during a check that then passes still wins.
                await Promise.race([cancelled, check(downloadedPath)]);
                await d.move(downloadedPath, bookPath);
            } finally {
                following.delete(id);
                d.remove(folderPath(id));
            }
        })();
        return {
            done,
            cancel: () => {
                // Without its note, a download that the app stops before it has ended is not found again.
                d.remove(notePath(id));
                task?.cancel();
                rejectCancelled(new Error("Cancelled"));
            },
        };
    }

    /** Downloads a book in the system, and puts it at `request.bookPath` (see `transferBook`). */
    function download(request: DownloadRequest, callbacks: DownloadCallbacks): BookTransfer {
        const id = `bl-${Date.now()}-${++downloadCount}`;
        following.add(id);
        const note: Note = { url: request.url, sourcePage: request.sourcePage };
        return transferBook(
            id,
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
     * follows. One that failed meanwhile ends in failure as it is followed; the existing Bloom Reader ignores such a
     * download. It deletes everything else in the downloads folder, which a download left that will not end.
     */
    async function findDownloads(): Promise<FoundDownload[]> {
        d.ensureFolder(Locations.DownloadsFolder);
        const found: FoundDownload[] = [];
        // Each is claimed as it is found, before anything else can run, so that a second call does not follow it too.
        const claim = (id: string, note: Note, start: () => Transfer) => {
            following.add(id);
            found.push({
                url: note.url,
                sourcePage: note.sourcePage,
                follow: (bookPath, callbacks) => transferBook(id, start, bookPath, callbacks),
                discard: () => {
                    const task = start();
                    task.done.catch(() => {});
                    task.cancel();
                    following.delete(id);
                    d.remove(folderPath(id));
                },
            });
        };
        for (const { id, url } of await d.list()) {
            if (following.has(id)) continue;
            const note = readNote(id);
            if (note) {
                claim(id, { url, sourcePage: note.sourcePage }, () => d.attach(id));
                continue;
            }
            // `download` writes the note before it hands the download to the system, and Cancel removes it, so a
            // download without one was cancelled, though the app stopped before the system took the Cancel.
            const task = d.attach(id);
            task.done.catch(() => {});
            task.cancel();
            d.remove(folderPath(id));
        }
        for (const name of d.entryNames(Locations.DownloadsFolder)) {
            if (following.has(name)) continue;
            // The system lists a download until it hands the app the file, so a folder that it no longer lists, with a
            // note and a file, holds a file that the system finished with. `transferBook`'s check refuses one that is not a
            // whole book, such as the page of an HTTP error on iOS. One whose checks were cut off MAX_CHECKS times is
            // not checked again, because the check may be what stopped the app, and would then stop it at every start;
            // it fails as it is followed, so the user hears of it as of any download that fails.
            const note = readNote(name);
            const checkedOut = (note?.checks ?? 0) >= MAX_CHECKS;
            if (checkedOut) console.warn(`[downloads] The app stopped each time it checked ${name}, which fails.`);
            if (note?.url && d.entryNames(folderPath(name)).some((entry) => entry !== NOTE_NAME))
                claim(name, { url: note.url, sourcePage: note.sourcePage }, () =>
                    checkedOut ? checkCutOffTwice() : arrived
                );
            else d.remove(Path.join(Locations.DownloadsFolder, encodeURIComponent(name)));
        }
        return found;
    }

    return { download, findDownloads };
}

export type BookDownloader = ReturnType<typeof createBookDownloader>;
