import type { RemovableKeyValueStorage } from "@shared/util/keyValueStorage";

/** The key under which the app keeps the open book, while one is open. */
export const OPEN_BOOK_KEY = "bloomreader.openBook";

/** What `createBookReopener` needs from the device. */
export type BookReopenerDevice = {
    /** Where the book is kept, so that it outlives the app's process. React Native's AsyncStorage has this shape. */
    storage: RemovableKeyValueStorage;
    /**
     * Whether Android made the app's activity again from the state that it saved, as it does when it ended the app's
     * process while the app was in the background and the user comes back to it. False on a fresh start.
     */
    activityRecreated(): boolean;
    /** Whether the book file at a path is still there. */
    exists(path: string): boolean;
};

/** The book to open again, and the shelves that were open under it, from the top level down, by id. */
export type BookToReopen = { path: string; shelfIds: string[] };

/**
 * Brings back the book that was open when Android ended the app's process in the background, as the existing Bloom
 * Reader's ReaderActivity comes back when Android recreates it, over the shelves that were open under it, as Android
 * recreates their ShelfActivity under the reader. A fresh start, such as after the user swiped the app away, shows the
 * book list, because the activity was not recreated then. When the WebView's page process ends with a book open, the
 * new page opens that book again too.
 */
export function createBookReopener(device: BookReopenerDevice) {
    let taken = false;
    let pageEnded = false;
    return {
        /** Keeps the book that has just opened, and the shelves open under it. */
        opened(book: BookToReopen): Promise<void> {
            return device.storage.setItem(OPEN_BOOK_KEY, JSON.stringify(book));
        },
        /** Forgets the book that has just closed. */
        closed(): Promise<void> {
            return device.storage.removeItem(OPEN_BOOK_KEY);
        },
        /** Keeps the open book for the page that takes the place of the one whose process ended. */
        pageEnded(): void {
            pageEnded = true;
        },
        /**
         * The book to open again: once per run of the app, the book that was open when the process ended, if Android
         * recreated the activity; and once after each end of the page process, the book that was open then. Undefined
         * otherwise, and when the book file is gone. Forgets the book either way.
         */
        async take(): Promise<BookToReopen | undefined> {
            if (taken && !pageEnded) return undefined;
            const reopen = pageEnded || device.activityRecreated();
            taken = true;
            pageEnded = false;
            const stored = await device.storage.getItem(OPEN_BOOK_KEY);
            if (stored === null) return undefined;
            await device.storage.removeItem(OPEN_BOOK_KEY);
            const book = JSON.parse(stored) as BookToReopen;
            return reopen && device.exists(book.path) ? book : undefined;
        },
    };
}
