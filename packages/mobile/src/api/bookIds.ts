import { createBookIds } from "bloom-reader-shared/books/bookIds";
import {
    collectionForFrontend,
    StoredCollection,
} from "bloom-reader-shared/books/storedCollection";
import type { BookCollection } from "bloom-reader-shared/models/BookCollection";
import { isReadInPlace } from "../storage/sdCard";

// The app's book ids, for as long as it runs.
const bookIds = createBookIds();

export const bookIdFor = bookIds.idFor;
export const bookPathFor = bookIds.pathFor;

/** The collection as the frontend sees it, with the books and shelves on an SD card marked as read in place. */
export function frontendCollection(
    collection: StoredCollection
): BookCollection {
    return collectionForFrontend(collection, (book) => bookIdFor(book.filepath), (path) => isReadInPlace(path));
}
