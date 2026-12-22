import { z } from "zod";
import type { BookCollection } from "../models/BookCollection";
import {
    type Book,
    type Shelf,
    shelfSchema,
    isShelf,
    recursiveListForShelf,
    tagsOf,
} from "../models/BookOrShelf";
import { decodeIfEncoded, nameFromPath } from "../util/FileUtil";
import { bookTitle } from "./bookMeta";
import { naturalCompare } from "./naturalCompare";

/** A book's titles by language, without any that is not a string. */
function titlesOf(titles: unknown): Record<string, string> {
    if (!titles || typeof titles !== "object" || Array.isArray(titles)) return {};
    return Object.fromEntries(
        Object.entries(titles).filter((entry): entry is [string, string] => typeof entry[1] === "string")
    );
}

// The collection as a backend stores it, and the rules that change it. Each function takes data and gives data; the
// backend reads and writes the files and the stored lists.

// A backend stores StoredBook and StoredShelf as they are. The stored book list carries no format version. When the
// shape of StoredBook or StoredShelf first changes, the list gains a version field: a list with no version reads as
// format 1 and is converted to the new shape.

/** What a backend stores about a book. The frontend never sees `filepath` or `thumbPath`. */
export interface StoredBook {
    /** The book's file, as a percent-encoded file:// URL. It identifies the book. */
    filepath: string;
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
    title?: string;
    /** The shelf's .bloomshelf file, as a percent-encoded file:// URL. */
    filepath: string;
    modifiedAt: number;
}

export type StoredBookOrShelf = StoredBook | StoredShelf;

// What each entry of a stored list must have, without which the collection cannot be used. The other fields may hold
// anything, because bookForFrontend and shelfForFrontend read them with care.
const storedBooksSchema = z.array(z.looseObject({ filepath: z.string() }));
const storedShelvesSchema = z.array(
    z.looseObject({ filepath: z.string(), ...shelfSchema.pick({ id: true, label: true, color: true }).shape })
);

/** The books that a stored list's text holds. Throws when the text is damaged. */
export function parseStoredBooks(text: string): StoredBook[] {
    return storedBooksSchema.parse(JSON.parse(text)) as unknown as StoredBook[];
}

/** The shelves that a stored list's text holds. Throws when the text is damaged. */
export function parseStoredShelves(text: string): StoredShelf[] {
    return storedShelvesSchema.parse(JSON.parse(text)) as unknown as StoredShelf[];
}

/**
 * The shelf that a .bloomshelf file's text describes, read as the existing Bloom Reader reads it. Throws when the
 * text is not JSON or has no string `id`. A missing or unreadable colour is white, and a missing label is empty, so
 * the shelf is named by its file; tags and a title that are not what they should be are read as none. So no file can
 * put a shelf into the collection that the frontend's schema refuses.
 */
export function parseShelfFile(
    text: string
): Omit<StoredShelf, "filepath" | "modifiedAt"> {
    const file = z.looseObject({ id: z.string() }).parse(JSON.parse(text));
    return {
        id: file.id,
        label: shelfSchema.shape.label.safeParse(file.label).data ?? [],
        color: typeof file.color === "string" ? file.color : "ffffff",
        tags: tagsOf(file.tags),
        title: typeof file.title === "string" ? file.title : undefined,
    };
}

export interface StoredCollection {
    books: StoredBook[];
    shelves: StoredShelf[];
}

export function emptyStoredCollection(): StoredCollection {
    return { books: [], shelves: [] };
}

/**
 * The collection with new books and shelves added. Each new book takes the place of a book from the same file, and
 * each new shelf the place of a shelf with the same id or from the same file, since that file now holds only the new shelf.
 * A shelf whose file `readInPlace` picks (one on an SD card) never takes the place of a shelf with its id that is not,
 * so that the books folder's copy of a shelf stays listed while the card's copy is there too; the card file's earlier
 * entry still goes.
 */
export function mergeIntoCollection(
    collection: StoredCollection,
    newItems: StoredCollection,
    readInPlace: (filepath: string) => boolean = () => false
): StoredCollection {
    const books = newItems.books.reduce(
        (combinedBooks, newBook) => [
            ...combinedBooks.filter((b) => b.filepath !== newBook.filepath),
            newBook,
        ],
        collection.books
    );
    const shelves = newItems.shelves.reduce((combinedShelves, newShelf) => {
        const others = combinedShelves.filter((s) => s.filepath !== newShelf.filepath);
        if (readInPlace(newShelf.filepath) && others.some((s) => s.id === newShelf.id && !readInPlace(s.filepath)))
            return others;
        return [...others.filter((s) => s.id !== newShelf.id), newShelf];
    }, collection.shelves);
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
        storedPaths.set(decodeIfEncoded(item.filepath), item.filepath);
    return filePaths.map(
        (filePath) => storedPaths.get(decodeIfEncoded(filePath)) ?? filePath
    );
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
 * The collection as the frontend sees it: no paths, and each book named by the id that `bookId` gives it. Two books
 * with the same title both appear, as in the existing Bloom Reader. The items whose files `readInPlace` picks are
 * marked `readInPlace`. The books, and the shelves, come in the order of their files' paths, so that the book list,
 * which keeps that order among items of the same name, orders them as the existing Bloom Reader's AlphanumComparator
 * does.
 */
export function collectionForFrontend(
    collection: StoredCollection,
    bookId: (book: StoredBook) => string,
    readInPlace: (filepath: string) => boolean = () => false
): BookCollection {
    const marked = <T>(item: T, filepath: string): T => (readInPlace(filepath) ? { ...item, readInPlace: true } : item);
    return {
        books: byPath(collection.books).map((book) => marked(bookForFrontend(book, bookId(book)), book.filepath)),
        shelves: byPath(collection.shelves).map((shelf) => marked(shelfForFrontend(shelf), shelf.filepath)),
    };
}

function byPath<T extends { filepath: string }>(items: T[]): T[] {
    return [...items].sort((a, b) => naturalCompare(a.filepath, b.filepath));
}

/** One shelf as the frontend sees it: no path, but the name of its file, which names a shelf whose label cannot. */
export function shelfForFrontend(shelf: StoredShelf): Shelf {
    return {
        id: shelf.id,
        label: shelf.label,
        name: decodeIfEncoded(nameFromPath(shelf.filepath)).replace(
            /\.bloomshelf$/i,
            ""
        ),
        color: shelf.color,
        tags: tagsOf(shelf.tags),
        title: shelf.title,
    };
}

/**
 * One book as the frontend sees it, named by `id`. A book stored before its title rule named an untitled book by its
 * file still has an empty title, so the rule applies here too. Its fields come from the book's meta.json, which may hold
 * something other than strings; such values are left out, because the bridge refuses a collection with one book that
 * does not fit bookSchema.
 */
export function bookForFrontend(book: StoredBook, id: string): Book {
    return {
        id,
        title: bookTitle(typeof book.title === "string" ? book.title : undefined, book.filepath),
        allTitles: titlesOf(book.allTitles),
        features: tagsOf(book.features),
        hasThumbnail: !!book.thumbPath,
        modifiedAt: book.modifiedAt,
        tags: tagsOf(book.tags),
    };
}