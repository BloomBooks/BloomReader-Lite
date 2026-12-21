import { serialQueue } from "@shared/util/serialQueue";
import type { ToBloomPlayerMessage } from "@shared/toBackend/bloomPlayerMessages";

type PageData = Record<string, unknown>;

/** Where the page data is kept. AsyncStorage has this shape. */
export type KeyValueStorage = {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
};

/**
 * The storage key of a book's page data: its path inside the books folder, which it keeps when it is downloaded again.
 * Not the whole path, because iOS moves the app's folders to a new path when the app is updated.
 */
export function pageDataKey(bookPath: string, booksFolder: string): string {
    const folder = booksFolder.endsWith("/") ? booksFolder : `${booksFolder}/`;
    const inFolder = bookPath.startsWith(folder) ? bookPath.slice(folder.length) : bookPath;
    return `bloomreader.pageData:${inFolder}`;
}

/**
 * Keeps what Bloom Player's activities store for their pages (`storePageData`), for each book, and gives it back when
 * the book is opened again (`restorePageData`), so that a reader's answers in a book's quizzes survive closing it and
 * the app.
 */
export function createPageDataStore(storage: KeyValueStorage, booksFolder: string) {
    const storageKey = (bookPath: string) => pageDataKey(bookPath, booksFolder);
    // The book opened last. Its data is read once when it opens, and each value is added to that copy.
    let openBook: { path: string; data: Promise<PageData> } | undefined;
    // Each write waits for the one before, so that the last value of a key is the one saved.
    const writesInTurn = serialQueue();

    const read = async (bookPath: string): Promise<PageData> => {
        try {
            const json = await storage.getItem(storageKey(bookPath));
            const data: unknown = json ? JSON.parse(json) : {};
            return typeof data === "object" && data !== null ? (data as PageData) : {};
        } catch (e) {
            console.warn("Could not read the book's page data.", e);
            return {};
        }
    };

    return {
        /** The book that Bloom Player shows next. */
        bookOpened(bookPath: string): void {
            // After the writes still running, which may be this book's own.
            openBook = { path: bookPath, data: writesInTurn(() => read(bookPath)) };
        },

        /** The message that gives Bloom Player the open book's page data, or undefined when no book is open. */
        async restoreMessage(): Promise<ToBloomPlayerMessage | undefined> {
            if (!openBook) return undefined;
            return { messageType: "restorePageData", pageData: await openBook.data };
        },

        /** Keeps one value for the open book. */
        store(key: string, value: unknown): Promise<void> {
            const book = openBook;
            // With no book open, it waits for the writes before, as a write would.
            if (!book) return writesInTurn(async () => {});
            return writesInTurn(async () => {
                const data = await book.data;
                data[key] = value;
                await storage.setItem(storageKey(book.path), JSON.stringify(data));
            }).catch((e) => console.warn("Could not save the book's page data.", e));
        },
    };
}
