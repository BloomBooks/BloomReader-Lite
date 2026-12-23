import type { BookTransfer, DownloadCallbacks, DownloadRequest } from "bloom-reader-shared/backend/downloads";

/** The parts of Electron's DownloadItem that a download uses. Tests give a fake. */
export type DownloadItem = {
    setSavePath(path: string): void;
    getReceivedBytes(): number;
    getTotalBytes(): number;
    canResume(): boolean;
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

/** A download that Bloom Library started, which is saved to a file of its own from the moment that it was offered. */
export type OfferedDownload = {
    readonly filePath: string;
    /** How the download ended. */
    readonly ended: Promise<"completed" | "cancelled" | "interrupted">;
    onProgress: DownloadCallbacks["onProgress"];
    /** Stops the download, unless it has ended. */
    cancel(): void;
};

/** How long a download whose connection broke waits before it goes on, each time that it breaks. */
const RESUME_AFTER_MS = [1_000, 5_000, 15_000];

/** Runs the downloads that Bloom Library starts in its view. */
export function createDownloader(d: DownloaderDevice) {
    /**
     * Takes a download that Electron offers. Call it before the event's handler returns, because Electron otherwise asks
     * the user where to save the file.
     */
    function take(item: DownloadItem): OfferedDownload {
        const filePath = d.newFilePath();
        item.setSavePath(filePath);
        // Electron destroys the item once it is done, and a call to it then throws.
        let isDone = false;
        const offered: OfferedDownload = {
            filePath,
            ended: new Promise((resolve) =>
                item.once("done", (_event, state) => {
                    isDone = true;
                    resolve(state);
                })
            ),
            onProgress: () => {},
            cancel: () => {
                if (!isDone) item.cancel();
            },
        };
        let breaks = 0;
        item.on("updated", (_event, state) => {
            if (state === "progressing") offered.onProgress(item.getReceivedBytes(), item.getTotalBytes());
            else if (!item.canResume() || breaks === RESUME_AFTER_MS.length) item.cancel();
            else
                setTimeout(() => {
                    if (!isDone) item.resume();
                }, RESUME_AFTER_MS[breaks++]);
        });
        return offered;
    }

    /** Follows a download that `take` took, as the download service's device does (DownloadDevice). */
    function download({ offer, bookPath }: DownloadRequest<OfferedDownload>, callbacks: DownloadCallbacks): BookTransfer {
        if (!offer) throw new Error("Only Bloom Library starts a download.");
        let cancelled = false;
        offer.onProgress = callbacks.onProgress;
        const run = async () => {
            try {
                const state = await offer.ended;
                if (state !== "completed") throw new Error(`The download was ${state}.`);
                await callbacks.check(d.urlOf(offer.filePath));
                if (cancelled) throw new Error("The download was cancelled.");
                await d.move(offer.filePath, bookPath);
            } finally {
                d.removeFile(offer.filePath);
            }
        };
        return {
            done: run(),
            cancel: () => {
                cancelled = true;
                offer.cancel();
            },
        };
    }

    return { take, download };
}
