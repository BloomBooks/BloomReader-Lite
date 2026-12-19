import { createBookIds } from "@shared/books/bookIds";
import {
    collectionForFrontend,
    StoredCollection,
} from "@shared/books/storedCollection";
import type { BookCollection } from "@shared/models/BookCollection";

// The app's book ids, for as long as it runs.
const bookIds = createBookIds();

export const bookIdFor = bookIds.idFor;
export const bookPathFor = bookIds.pathFor;

/** The collection as the frontend sees it. */
export function frontendCollection(
    collection: StoredCollection
): BookCollection {
    return collectionForFrontend(collection, (book) =>
        bookIdFor(book.filepath)
    );
}
