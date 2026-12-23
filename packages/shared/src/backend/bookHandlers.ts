import type { StoredCollection } from "../books/storedCollection";
import type { Handlers } from "../bridge/contract";
import type { BookCollection } from "../models/BookCollection";
import type { BookCollectionStore } from "./bookCollection";
import type { Sharing } from "./sharing";

/** Finds what a request names. Each function throws when the collection does not have it. */
export type CollectionItems = ReturnType<typeof createCollectionItems>;

/**
 * @param getCollection Gives the collection as it is when a request arrives, so an answer never holds a collection older
 * than the last write.
 * @param bookPathFor The path of the book that the frontend names by an id.
 */
export function createCollectionItems(getCollection: () => StoredCollection, bookPathFor: (bookId: string) => string) {
    return {
        book(bookId: string) {
            const path = bookPathFor(bookId);
            const book = getCollection().books.find((b) => b.filepath === path);
            if (!book) throw new Error("The book is not in the collection.");
            return book;
        },
        shelf(shelfId: string) {
            const shelf = getCollection().shelves.find((s) => s.id === shelfId);
            if (!shelf) throw new Error("The shelf is not in the collection.");
            return shelf;
        },
    };
}

/** The answers to the requests about the collection, which are the same in every backend. */
export function collectionHandlers({
    items,
    collectionForFrontend,
    thumbnailUrl,
    deleteBookOrShelf,
}: {
    items: CollectionItems;
    /** The collection as it is now, as the frontend sees it. */
    collectionForFrontend: () => BookCollection;
    /** The URL at which the page gets a stored thumbnail. */
    thumbnailUrl: (thumbPath: string, bookModifiedAt: number) => string | Promise<string>;
    deleteBookOrShelf: BookCollectionStore["deleteBookOrShelf"];
}) {
    return {
        getBookCollection: collectionForFrontend,
        getThumbnail: async ({ bookId }) => {
            const book = items.book(bookId);
            if (!book.thumbPath) throw new Error("The book has no thumbnail.");
            return { url: await thumbnailUrl(book.thumbPath, book.modifiedAt) };
        },
        // The collection's listeners send the frontend the collection without the item.
        deleteBook: async ({ bookId }) => void (await deleteBookOrShelf(items.book(bookId))),
        // Deletes what is on the shelf too, as the existing Bloom Reader does.
        deleteShelf: async ({ shelfId }) => void (await deleteBookOrShelf(items.shelf(shelfId))),
    } satisfies Partial<Handlers>;
}

/** The answers to the requests to share books and shelves. */
export function sharingHandlers(
    items: CollectionItems,
    sharing: Pick<Sharing, "shareBook" | "shareBundle" | "cancelBundle">
) {
    return {
        shareBook: async ({ bookId, dialogTitle }) => sharing.shareBook(items.book(bookId).filepath, dialogTitle),
        shareBundle: async ({ bookIds, shelfIds, dialogTitle }) =>
            sharing.shareBundle(
                [...bookIds.map(items.book), ...shelfIds.map(items.shelf)].map((item) => item.filepath),
                dialogTitle
            ),
        cancelShareBundle: () => sharing.cancelBundle(),
    } satisfies Partial<Handlers>;
}
