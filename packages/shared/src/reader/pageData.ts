import { serialQueue } from "../util/serialQueue";

export type PageData = Record<string, unknown>;

/** Where the page data is kept. React Native's AsyncStorage has this shape. */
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
 * the app. A backend makes one with its own storage.
 */
export function createPageDataStore(storage: KeyValueStorage, booksFolder: string) {
    const storageKey = (bookPath: string) => pageDataKey(bookPath, booksFolder);
    // Each read and write waits for the writes before it, so that the last value of a key is the one saved, and a
    // book that opens again gets the values that it stored as it closed.
    const inTurn = serialQueue();

    // Text that is not page data counts as none. Storage that cannot be read rejects, so that a value stored then
    // does not replace the book's other values.
    const read = async (bookPath: string): Promise<PageData> => {
        const json = await storage.getItem(storageKey(bookPath));
        try {
            const data: unknown = json ? JSON.parse(json) : {};
            return typeof data === "object" && data !== null ? (data as PageData) : {};
        } catch (e) {
            console.warn("The book's page data is not JSON.", e);
            return {};
        }
    };

    return {
        /** What the book's pages stored, for Bloom Player's `restorePageData`. */
        get: (bookPath: string): Promise<PageData> =>
            inTurn(() => read(bookPath)).catch((e) => {
                console.warn("Could not read the book's page data.", e);
                return {};
            }),

        /** Keeps one value for one of the book's pages, unless the values that it already has cannot be read. */
        store: (bookPath: string, key: string, value: unknown): Promise<void> =>
            inTurn(async () => {
                const data = await read(bookPath);
                data[key] = value;
                await storage.setItem(storageKey(bookPath), JSON.stringify(data));
            }).catch((e) => console.warn("Could not save the book's page data.", e)),
    };
}

