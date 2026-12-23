import type { DownloadCallbacks, FoundDownload } from "bloom-reader-shared/backend/downloads";

/** The parts of Electron's DownloadItem that a download uses. Tests give a fake. */
export type DownloadItem = {
    setSavePath(path: string): void;
    getReceivedBytes(): number;
    getTotalBytes(): number;
    resume(): void;
    cancel(): void;
    on(event: "updated", listener: (event: unknown, state: "progressing" | "interrupted") => void): unknown;
    once(event: "done", listener: (event: unknown, state: "completed" | "cancelled" | "interrupted") => void): unknown;
};

export type DownloaderDevice = {
    /** A path for a file that does not exist yet, outside the books folder. */
    newFilePath: () => string;
    /** The file:// URL of a path. */
    urlOf: (path: string) => string;
    /** Moves a file to a file:// URL, in place of any file there. */
    move: (fromPath: string, to: string) => Promise<void>;
    removeFile: (path: string) => void;
};

/** How long a download whose connection broke waits before it goes on, each time that it breaks. */
const RESUME_AFTER_MS = [1_000, 5_000, 15_000];

/**
 * Takes a download that Bloom Library started in its view, for the shared code to follow. Call it before the handler of
 * Electron's event returns, because Electron otherwise asks the user where to save the file.
 */
export function takeDownload(d: DownloaderDevice, item: DownloadItem, url: string, sourcePage: string): FoundDownload {
    const filePath = d.newFilePath();
    item.setSavePath(filePath);
    let onProgress: DownloadCallbacks["onProgress"] = () => {};
    // Electron destroys the item once it is done, and a call to it then throws.
    let isDone = false;
    const ended = new Promise<string>((resolve) =>
        item.once("done", (_event, state) => {
            isDone = true;
            resolve(state);
        })
    );
    const stop = () => {
        if (!isDone) item.cancel();
    };
    let breaks = 0;
    let isWaiting = false;
    // Electron says "interrupted" here only of a download that can go on. Any other one is done.
    item.on("updated", (_event, state) => {
        if (state === "progressing") onProgress(item.getReceivedBytes(), item.getTotalBytes());
        else if (isWaiting) return;
        else if (breaks === RESUME_AFTER_MS.length) item.cancel();
        else {
            isWaiting = true;
            setTimeout(() => {
                isWaiting = false;
                if (!isDone) item.resume();
            }, RESUME_AFTER_MS[breaks++]);
        }
    });

    return {
        url,
        sourcePage,
        discard: stop,
        follow: (bookPath, callbacks) => {
            onProgress = callbacks.onProgress;
            let cancelled = false;
            const arrive = async () => {
                try {
                    const state = await ended;
                    if (state !== "completed") throw new Error(`The download was ${state}.`);
                    await callbacks.check(d.urlOf(filePath));
                    if (cancelled) throw new Error("The download was cancelled.");
                    await d.move(filePath, bookPath);
                } finally {
                    d.removeFile(filePath);
                }
            };
            return {
                done: arrive(),
                cancel: () => {
                    cancelled = true;
                    stop();
                },
            };
        },
    };
}
