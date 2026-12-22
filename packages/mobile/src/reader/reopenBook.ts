import type { RemovableKeyValueStorage } from "bloom-reader-shared/util/keyValueStorage";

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

/** The stored book, or undefined when the value stored is damaged. */
function parseStored(stored: string): BookToReopen | undefined {
    try {
        const book = JSON.parse(stored) as BookToReopen;
        if (typeof book?.path === "string" && Array.isArray(book.shelfIds)) return book;
    } catch (e) {
        console.warn("Could not read the book to open again.", e);
    }
    return undefined;
}

/**
 * Brings back the book that was open when Android ended the app's process in the background, as the existing Bloom
 * Reader's ReaderActivity comes back when Android recreates it, over the shelves that were open under it, as Android
 * recreates their ShelfActivity under the reader. A fresh start, such as after the user swiped the app away, shows the
 * book list, because the activity was not recreated then. When the system ends the WebView's page process with a book
 * open, the new page opens that book again too; when the page crashed, or when the book was itself reopened after the
 * page before ended, it does not, so that a book that ends the page cannot do so again and again.
 */
export function createBookReopener(device: BookReopenerDevice) {
    // The book open now, which the page of this run of the app opened.
    let current: BookToReopen | undefined;
    // The book that was open when the system ended the page, for the page that replaces it.
    let afterPageEnd: BookToReopen | undefined;
    // The path of the book that the page reopened after the system ended the page before it, while it is open. iOS
    // does not say whether a page crashed, so a book whose page ends again is not reopened again, lest it end every page.
    let reopenedPath: string | undefined;
    // How many times a book has opened or closed, or the page has asked for the book of the run before. That book is only
    // for the first of these, and none is wanted once a book opens or closes while `take` waits for the storage: the user
    // has tapped another book, or another app has sent a file.
    let changes = 0;
    return {
        /** Keeps the book that has just opened, and the shelves open under it. */
        opened(book: BookToReopen): Promise<void> {
            changes++;
            current = book;
            if (book.path !== reopenedPath) reopenedPath = undefined;
            return device.storage.setItem(OPEN_BOOK_KEY, JSON.stringify(book));
        },
        /** Forgets the book that has just closed. */
        closed(): Promise<void> {
            changes++;
            afterPageEnd = undefined;
            current = undefined;
            reopenedPath = undefined;
            return device.storage.removeItem(OPEN_BOOK_KEY);
        },
        /**
         * The page process ended: the book that is open, if any, is for the page that takes its place, unless the
         * page crashed or the book was itself reopened after the page before ended, when the book is forgotten as if
         * it had closed.
         */
        async pageEnded(crashed: boolean): Promise<void> {
            afterPageEnd = crashed || current?.path === reopenedPath ? undefined : current;
            if (current && !afterPageEnd) await device.storage.removeItem(OPEN_BOOK_KEY);
            current = undefined;
            reopenedPath = undefined;
        },
        /**
         * The book to open again: once after each end of the page process, the book that was open then; and once per
         * run of the app, before any other book opens or closes, the book that was open when the process ended, if
         * Android recreated the activity. Undefined otherwise, and when the book file is gone. Forgets the book either
         * way.
         */
        async take(): Promise<BookToReopen | undefined> {
            if (afterPageEnd) {
                const book = afterPageEnd;
                afterPageEnd = undefined;
                const before = changes;
                await device.storage.removeItem(OPEN_BOOK_KEY);
                if (changes !== before || !device.exists(book.path)) return undefined;
                reopenedPath = book.path;
                return book;
            }
            if (changes > 0) return undefined;
            const before = ++changes;
            const stored = await device.storage.getItem(OPEN_BOOK_KEY);
            // A book that opened meanwhile is the one stored now.
            if (stored === null || changes !== before) return undefined;
            await device.storage.removeItem(OPEN_BOOK_KEY);
            const book = parseStored(stored);
            return book && changes === before && device.activityRecreated() && device.exists(book.path) ? book : undefined;
        },
    };
}
