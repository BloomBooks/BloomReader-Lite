import type { Arrival } from "bloom-reader-shared/bridge/contract";

/**
 * Whether a URL that opened the app is a file that another app sent: a content:// URI, or on old versions of Android a
 * file:// one. Other URLs that open the app, such as a development build's, are not files.
 */
function isSentFile(url: string): boolean {
    return url.startsWith("content:") || url.startsWith("file:");
}

/** What the handling of sent files needs. WebviewHost gives it the app's own; tests give it fakes. */
export type SentFilesDevice = {
    /** Adds the file to the collection, and gives what became of it. */
    importFile: (url: string) => Promise<Arrival>;
    /** Keeps what became of the file for the book list (see the contract's `takeArrivals`). */
    fileSent: (arrival: Arrival) => void;
    /** Brings the book list to the front: closes Bloom Library and the book that is open. */
    showBookList: () => void;
};

/**
 * Adds the files that other apps send, each as it arrives, as the existing Bloom Reader does, and keeps what became of
 * each for the book list.
 */
export function createSentFiles(d: SentFilesDevice) {
    const add = (url: string) =>
        d
            .importFile(url)
            .then(d.fileSent)
            .catch((e) => console.warn("Could not add a file that another app sent.", e));
    return {
        /** The URL that started the app, if any. */
        appStarted: async (url: string | null): Promise<void> => {
            if (url && isSentFile(url)) await add(url);
        },
        /** A URL that opened the app while it ran. As in the existing Bloom Reader, the book list comes to the front. */
        received: async (url: string): Promise<void> => {
            if (!isSentFile(url)) return;
            d.showBookList();
            await add(url);
        },
    };
}
