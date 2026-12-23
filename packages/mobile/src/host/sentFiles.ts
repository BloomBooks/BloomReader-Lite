import type { Arrival } from "bloom-reader-shared/bridge/contract";
import type { RemovableKeyValueStorage } from "bloom-reader-shared/util/keyValueStorage";
import { serialQueue } from "bloom-reader-shared/util/serialQueue";

/** The key under which the app keeps the URL of the file that started it, once that file's import has ended. */
export const START_FILE_DONE_KEY = "bloomreader.startFileDone";

/**
 * Whether a URL that opened the app is a file that another app sent: a content:// URI, or on old versions of Android a
 * file:// one. Other URLs that open the app, such as a development build's, are not files.
 */
function isSentFile(url: string): boolean {
    return url.startsWith("content:") || url.startsWith("file:");
}

/**
 * Whether a URL that opened the app is the copy of a sent file that iOS made for it, in the Inbox of the app's Documents
 * folder, which iOS leaves for the app to delete. iOS may give either of its two paths to the folder, one through
 * /private. Only a file right in the Inbox counts, because the app deletes what counts.
 * @param documentsFolder The file:// URL of the app's Documents folder. No other app's file is in it on Android.
 */
export function isInboxCopy(url: string, documentsFolder: string): boolean {
    const pathOf = (fileUrl: string) => fileUrl.replace(/^file:\/\/(\/private(?=\/var\/))?/, "");
    const inbox = `${pathOf(documentsFolder).replace(/\/$/, "")}/Inbox/`;
    if (!url.startsWith("file:") || !pathOf(url).startsWith(inbox)) return false;
    const name = pathOf(url).slice(inbox.length);
    const leadsElsewhere = /\/|%2f/i.test(name);
    const isFolder = /^(\.|%2e)*$/i.test(name);
    return !leadsElsewhere && !isFolder;
}

/** What the handling of sent files needs. startHost gives it the app's own; tests give it fakes. */
export type SentFilesDevice = {
    /** Adds the file to the collection, and gives what became of it. */
    importFile: (url: string) => Promise<Arrival>;
    /** Deletes the copy of the file that the system made for the app, if it made one. */
    removeCopy: (url: string) => void;
    /** Keeps what became of the file for the book list (see the contract's `takeArrivals`). */
    fileSent: (arrival: Arrival) => void;
    /**
     * Whether Android made the app's activity again from the state that it saved. The activity then still has the URL
     * that first started it.
     */
    activityRecreated: () => boolean;
    /**
     * The URLs that have opened the app since the last call, apart from the one that first started it. Undefined on a
     * platform that gives each of them only in its event.
     */
    takeSentUrls: () => string[] | undefined;
    /** Where START_FILE_DONE_KEY is kept, so that it outlives the app's process. */
    storage: RemovableKeyValueStorage;
    /** Brings the book list to the front: closes Bloom Library and the book that is open. */
    showBookList: () => void;
};

/**
 * Adds the files that other apps send, each as it arrives, as the existing Bloom Reader does, and keeps what became of
 * each for the book list.
 */
export function createSentFiles(d: SentFilesDevice) {
    // One at a time, so that of two copies of a book, each import sees whether the other has saved a newer one.
    const oneAtATime = serialQueue();
    const add = (url: string) =>
        oneAtATime(() =>
            d
                .importFile(url)
                .then(d.fileSent)
                .finally(() => d.removeCopy(url))
        ).catch((e) => console.warn("Could not add a file that another app sent.", e));
    // As in the existing Bloom Reader, the book list comes to the front.
    const receive = async (url: string): Promise<void> => {
        if (!isSentFile(url)) return;
        d.showBookList();
        await add(url);
    };
    return {
        /**
         * The URL that started the app, if any. As the existing Bloom Reader (alreadyOpenedFileFromIntent), it does not
         * add the file again when Android recreates the activity. A file whose import had not ended, because Android
         * ended the app during it, is added then.
         */
        appStarted: async (url: string | null): Promise<void> => {
            if (!url || !isSentFile(url)) return;
            // The file is added also when the storage fails.
            const failed = (e: unknown) => console.warn(`Could not read or store ${START_FILE_DONE_KEY}.`, e);
            if (d.activityRecreated() && (await d.storage.getItem(START_FILE_DONE_KEY).catch(failed)) === url) return;
            // The same file may have started the app before.
            await d.storage.removeItem(START_FILE_DONE_KEY).catch(failed);
            await add(url);
            await d.storage.setItem(START_FILE_DONE_KEY, url).catch(failed);
        },
        /**
         * Adds the files that have opened the app since it first started. Call it for each event of such a URL, with the
         * URL, and once as the app starts: when Android ended the app in the background and another app then sends a
         * file, the file comes before anything listens for the event.
         */
        received: async (url?: string): Promise<void> => {
            await Promise.all((d.takeSentUrls() ?? (url ? [url] : [])).map(receive));
        },
    };
}
