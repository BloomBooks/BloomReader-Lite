import type { BookCollection } from "../models/BookCollection";
import {
    goesOnShelf,
    recursiveListForShelf,
    ShelfLike,
} from "../models/BookOrShelf";
import { nameFromPath } from "../util/FileUtil";

// The collection as a backend stores it, and the rules that change it. Each function takes data and gives data; the
// backend reads and writes the files and the stored lists.

// If you change StoredBook or StoredShelf, increment COLLECTION_FORMAT_VERSION in
// packages/mobile/src/models/BookCollection.ts, because the mobile app stores them as they are.

/** What a backend stores about a book. The frontend never sees `filepath` or `thumbPath`. */
export interface StoredBook {
    filepath: string; // Used as the unique identifier
    title: string;
    allTitles: Record<string, string>;
    // A book's meta.json may have no tags.
    tags?: string[];
    // The values of BookFeatures, and any other feature that a book's meta.json lists.
    features: string[];
    thumbPath?: string;
    modifiedAt: number;
    brandingProjectName?: string;
    bloomdVersion?: number;
}

/** What a backend stores about a shelf: its .bloomshelf file, and where that is. */
export interface StoredShelf {
    id: string; // Used as the unique identifier
    label: Array<Record<string, string>>;
    color: string;
    // A shelf's file may have no tags.
    tags?: string[];
    filepath: string;
    modifiedAt: number;
}

export type StoredBookOrShelf = StoredBook | StoredShelf;

export interface StoredCollection {
    books: StoredBook[];
    shelves: StoredShelf[];
}

export interface StoredCollectionWithNewBook extends StoredCollection {
    newBook?: StoredBook;
}

export function emptyStoredCollection(): StoredCollection {
    return { books: [], shelves: [] };
}

export function isStoredShelf(item: StoredBookOrShelf): item is StoredShelf {
    return "label" in item;
}

/** The collection with a book added, in place of any book from the same file. */
export function withBook(
    collection: StoredCollection,
    book: StoredBook
): StoredCollection {
    return {
        books: [
            ...collection.books.filter((b) => b.filepath !== book.filepath),
            book,
        ],
        shelves: collection.shelves,
    };
}

/**
 * The collection with new books and shelves added. Each new book takes the place of a book from the same file, and
 * each new shelf the place of a shelf with the same id.
 */
export function mergeIntoCollection(
    collection: StoredCollection,
    newItems: StoredCollection
): StoredCollection {
    const books = newItems.books.reduce(
        (combinedBooks, newBook) => [
            ...combinedBooks.filter((b) => b.filepath !== newBook.filepath),
            newBook,
        ],
        collection.books
    );
    const shelves = newItems.shelves.reduce(
        (combinedShelves, newShelf) => [
            ...combinedShelves.filter((s) => s.id !== newShelf.id),
            newShelf,
        ],
        collection.shelves
    );
    return { books, shelves };
}

/** What deleting an item deletes: a book alone, or a shelf with everything on it and on the shelves inside it. */
export function itemsToDelete(
    item: StoredBookOrShelf,
    collection: StoredCollection
): StoredBookOrShelf[] {
    if (isStoredShelf(item)) return recursiveListForShelf(item, collection);
    else return [item];
}

/** The collection without the given books (matched by file) and shelves (matched by id). */
export function withoutItems(
    collection: StoredCollection,
    items: StoredBookOrShelf[]
): StoredCollection {
    return {
        books: collection.books.filter(
            (b) => !items.some((item) => item.filepath === b.filepath)
        ),
        shelves: collection.shelves.filter(
            (s) => !items.some((item) => isStoredShelf(item) && item.id === s.id)
        ),
    };
}

/**
 * The collection without the items whose files have gone from the public folders. An item in one of the app's own
 * folders stays, and so does one whose file is among `filePaths`, the files now in the public folders.
 */
export function withoutMissingFiles(
    collection: StoredCollection,
    filePaths: string[],
    privateDirs: string[]
): StoredCollection {
    const notRemovedFilter = (item: StoredBookOrShelf) =>
        privateDirs.some((dirPath) => item.filepath.startsWith(dirPath)) ||
        filePaths.some((filePath) => filePath === item.filepath);

    return {
        books: collection.books.filter(notRemovedFilter),
        shelves: collection.shelves.filter(notRemovedFilter),
    };
}

/**
 * Whether the collection's item for a file is as new as the file, so the file need not be read again.
 * @param modificationTime The file's, or undefined when the file does not exist or has none.
 */
export function isUpToDate(
    existing: StoredBookOrShelf | undefined,
    modificationTime: number | undefined
): boolean {
    return (
        !!existing && !!modificationTime && modificationTime === existing.modifiedAt
    );
}

/**
 * The collection may come from more than one folder, and two of them may hold a file with the same name. Of two books
 * that the frontend would show in the same place (on the same shelf, or at the top level) whose files have the same
 * name, keeps only the newer, in the place of the first.
 */
export function removeDuplicateBooks(
    books: StoredBook[],
    shelves: ShelfLike[]
): StoredBook[] {
    const key = (book: StoredBook) =>
        JSON.stringify([shownOn(book, shelves), nameFromPath(book.filepath)]);
    return books.reduce((kept, book) => {
        const duplicateIndex = kept.findIndex((k) => key(k) === key(book));
        if (duplicateIndex >= 0) {
            const duplicate = kept[duplicateIndex];
            kept[duplicateIndex] =
                book.modifiedAt > duplicate.modifiedAt ? book : duplicate;
        } else {
            kept.push(book);
        }
        return kept;
    }, [] as StoredBook[]);
}

/** The id of the shelf that the frontend shows a book on, or null for the top level (see goesOnShelf). */
function shownOn(book: StoredBook, shelves: ShelfLike[]): string | null {
    return (
        shelves.find((shelf) => goesOnShelf(book, shelf, shelves))?.id ?? null
    );
}

/**
 * The collection as the frontend sees it: no paths, each book named by the id that `bookId` gives it, and no
 * duplicate books.
 */
export function collectionForFrontend(
    collection: StoredCollection,
    bookId: (book: StoredBook) => string
): BookCollection {
    return {
        books: removeDuplicateBooks(
            collection.books,
            collection.shelves
        ).map((book) => ({
            id: bookId(book),
            title: book.title,
            allTitles: book.allTitles,
            features: book.features,
            hasThumbnail: !!book.thumbPath,
            tags: book.tags ?? [],
        })),
        shelves: collection.shelves.map((shelf) => ({
            id: shelf.id,
            label: shelf.label,
            color: shelf.color,
            tags: shelf.tags ?? [],
        })),
    };
}
