/** The keys under which a phone may hold what a book's activities stored for its pages, which nothing reads. */
export const PAGE_DATA_KEY_PREFIX = "bloomreader.pageData:";

/** The part of React Native's AsyncStorage that `removeStoredPageData` needs. */
export type KeyListingStorage = {
    getAllKeys(): Promise<readonly string[]>;
    multiRemove(keys: readonly string[]): Promise<void>;
};

/**
 * Removes the page data, such as a quiz's answers, that a phone may hold under `PAGE_DATA_KEY_PREFIX`. As in the
 * existing Bloom Reader, the app keeps no page data, so each opening of a book starts its activities empty.
 */
export async function removeStoredPageData(storage: KeyListingStorage): Promise<void> {
    const keys = (await storage.getAllKeys()).filter((key) => key.startsWith(PAGE_DATA_KEY_PREFIX));
    if (keys.length) await storage.multiRemove(keys);
}
