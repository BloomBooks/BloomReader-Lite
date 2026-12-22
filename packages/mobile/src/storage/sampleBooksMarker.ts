import type { RemovableKeyValueStorage } from "bloom-reader-shared/util/keyValueStorage";

/** Where the app keeps the hash of the sample books that it last copied in (see `sampleBooksHash`). */
export const SAMPLE_BOOKS_HASH_KEY = "bloomreader.sampleBooksHash";
/** Where builds before the hash kept the app version that last copied the sample books in. */
const SAMPLE_BOOKS_APP_VERSION_KEY = "bloomreader.sampleBooksAppVersion";


/**
 * On the first start after an update from a build that kept the app version, records the sample books as copied in
 * already, with their current hash. Those builds copied in the sample books that this build has, so copying them
 * again would bring back a sample book that the reader deleted, and replace another edition that the reader added
 * under its file name.
 */
export async function keepSampleBooksOfEarlierBuilds(storage: RemovableKeyValueStorage, hash: string): Promise<void> {
    if ((await storage.getItem(SAMPLE_BOOKS_APP_VERSION_KEY)) === null) return;
    await storage.setItem(SAMPLE_BOOKS_HASH_KEY, hash);
    await storage.removeItem(SAMPLE_BOOKS_APP_VERSION_KEY);
}
