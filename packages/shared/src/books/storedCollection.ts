import type { BookCollection } from "../models/BookCollection";
import {
    type Book,
    getParentShelfId,
    isShelf,
    recursiveListForShelf,
    ShelfLike,
    tagsOf,
} from "../models/BookOrShelf";
import { nameFromPath } from "../util/FileUtil";

// The collection as a backend stores it, and the rules that change it. Each function takes data and gives data; the
// backend reads and writes the files and the stored lists.

// A backend that stores StoredBook and StoredShelf as they are must give its stored format a version, and change it
// when they change (as packages/mobile does with COLLECTION_FORMAT_VERSION).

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

export function emptyStoredCollection(): StoredCollection {
    return { books: [], shelves: [] };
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
    if (isShelf(item)) return recursiveListForShelf(item, collection);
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
            (s) => !items.some((item) => isShelf(item) && item.id === s.id)
        ),
    };
}

/**
 * The collection without the items whose files have gone. The books folders are the truth and the stored collection
 * only a record of them, so an item stays only when its file is among `filePaths`, the files now in those folders.
 */
export function withoutMissingFiles(
    collection: StoredCollection,
    filePaths: string[]
): StoredCollection {
    const present = new Set(filePaths);
    const isPresent = (item: StoredBookOrShelf) => present.has(item.filepath);
    return {
        books: collection.books.filter(isPresent),
        shelves: collection.shelves.filter(isPresent),
    };
}

/**
 * The paths of the files in a folder's listing, each spelled as the collection spells it when the collection holds the
 * file. A listing gives each file's URL percent-encoded in its own way, while the collection holds the path that the
 * file was saved under, which may encode the same name differently.
 */
export function asStoredPaths(
    filePaths: string[],
    collection: StoredCollection
): string[] {
    const storedPaths = new Map<string, string>();
    for (const item of [...collection.books, ...collection.shelves])
        storedPaths.set(decodedPath(item.filepath), item.filepath);
    return filePaths.map(
        (filePath) => storedPaths.get(decodedPath(filePath)) ?? filePath
    );
}

function decodedPath(path: string): string {
    try {
        return decodeURIComponent(path);
    } catch {
        // A "%" that does not start an escape: the path is not encoded.
        return path;
    }
}

/**
 * Whether the collection's item for a file is as new as the file, so the file need not be read again.
 * @param modificationTime The file's, or null or undefined when the file does not exist or has none.
 */
export function isUpToDate(
    existing: StoredBookOrShelf | undefined,
    modificationTime: number | null | undefined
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
    const shelfIds = new Set(shelves.map((shelf) => shelf.id));
    const indexByKey = new Map<string, number>();
    const kept: StoredBook[] = [];
    for (const book of books) {
        // As in goesOnShelf, a book whose shelf the collection lacks is shown at the top level.
        const parentShelfId = getParentShelfId(book.tags);
        const shownOn =
            parentShelfId !== null && shelfIds.has(parentShelfId)
                ? parentShelfId
                : null;
        const key = JSON.stringify([shownOn, nameFromPath(book.filepath)]);
        const index = indexByKey.get(key);
        if (index === undefined) {
            indexByKey.set(key, kept.length);
            kept.push(book);
        } else if (book.modifiedAt > kept[index].modifiedAt) {
            kept[index] = book;
        }
    }
    return kept;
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
        ).map((book) => bookForFrontend(book, bookId(book))),
        shelves: collection.shelves.map((shelf) => ({
            id: shelf.id,
            label: shelf.label,
            color: shelf.color,
            tags: tagsOf(shelf.tags),
        })),
    };
}

/** One book as the frontend sees it, named by `id`. */
export function bookForFrontend(book: StoredBook, id: string): Book {
    return {
        id,
        title: book.title,
        allTitles: book.allTitles,
        features: book.features,
        hasThumbnail: !!book.thumbPath,
        modifiedAt: book.modifiedAt,
        tags: tagsOf(book.tags),
    };
}