import { collectionForFrontend, StoredCollection } from "@shared/books/storedCollection";
import type { BookCollection } from "@shared/models/BookCollection";

// The frontend names a book by an opaque id, never by its path (see the contract in packages/shared/src/bridge).
// Each path gets its id the first time the frontend is told of it, and keeps it while the app runs, so an id that
// the frontend got before the collection changed still names the same book.
const idsByPath = new Map<string, string>();
const pathsById = new Map<string, string>();

export function bookIdFor(filepath: string): string {
    let id = idsByPath.get(filepath);
    if (!id) {
        id = `book-${idsByPath.size + 1}`;
        idsByPath.set(filepath, id);
        pathsById.set(id, filepath);
    }
    return id;
}

/** The path of the book that the frontend names by an id. Throws for an id that the frontend was never given. */
export function bookPathFor(bookId: string): string {
    const path = pathsById.get(bookId);
    if (!path) throw new Error(`No book has the id "${bookId}".`);
    return path;
}

/** The collection as the frontend sees it. */
export function frontendCollection(collection: StoredCollection): BookCollection {
    return collectionForFrontend(collection, (book) => bookIdFor(book.filepath));
}
