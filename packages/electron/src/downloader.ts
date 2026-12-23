import type { BookTransfer, DownloadCallbacks, DownloadRequest } from "bloom-reader-shared/backend/downloads";

/** The parts of Electron's DownloadItem that a download uses. Tests give a fake. */
export type OfferedDownload = {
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

/** How many times a download whose connection breaks goes on from where it was. */
const MAX_RESUMES = 3;

/**
 * Runs the downloads that Bloom Library starts in its view. Electron offers each as an item, which it saves by itself
 * unless the app takes it before the event's handler returns.
 */
export function createDownloader(d: DownloaderDevice) {
    let offered: OfferedDownload | undefined;

    type Transfer = { item: OfferedDownload; cancelled: boolean; arrived: boolean };

    async function run(transfer: Transfer, { bookPath }: DownloadRequest, callbacks: DownloadCallbacks) {
        const { item } = transfer;
        const filePath = d.newFilePath();
        item.setSavePath(filePath);
        try {
            await new Promise<void>((resolve, reject) => {
                let resumes = 0;
                item.on("updated", (_event, state) => {
                    if (state === "progressing") callbacks.onProgress(item.getReceivedBytes(), item.getTotalBytes());
                    else if (item.canResume() && resumes++ < MAX_RESUMES) item.resume();
                    else item.cancel();
                });
                item.once("done", (_event, state) => {
                    transfer.arrived = true;
                    if (state === "completed") resolve();
                    else reject(new Error(`The download was ${state}.`));
                });
            });
            await callbacks.check(d.urlOf(filePath));
            if (transfer.cancelled) throw new Error("The download was cancelled.");
            await d.move(filePath, bookPath);
        } finally {
            d.removeFile(filePath);
        }
    }

    return {
        /**
         * Gives `start` the item, which it takes by calling `download` before it returns. An item that it does not take,
         * such as one whose URL names no file, is cancelled.
         */
        offer(item: OfferedDownload, start: () => void): void {
            offered = item;
            start();
            offered?.cancel();
            offered = undefined;
        },
        /** Follows the item offered, as the download service's device does (DownloadDevice). */
        download(request: DownloadRequest, callbacks: DownloadCallbacks): BookTransfer {
            const item = offered;
            if (!item) throw new Error("Only Bloom Library starts a download.");
            offered = undefined;
            const transfer = { item, cancelled: false, arrived: false };
            return {
                done: run(transfer, request, callbacks),
                cancel: () => {
                    transfer.cancelled = true;
                    // Electron destroys the item once it is done, and a call to it then throws.
                    if (!transfer.arrived) item.cancel();
                },
            };
        },
    };
}
