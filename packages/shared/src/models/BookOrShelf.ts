import { z } from "zod";
import { currentLang } from "../i18n/i18n";
import type { BookCollection } from "./BookCollection";

/**
 * A book as the frontend sees it. It holds no file path: a backend gives each book an opaque `id`, and the frontend
 * names the book by that id when it asks the backend to open it or for its thumbnail. What a backend stores about a
 * book is a StoredBook (src/books/storedCollection.ts).
 */
export const bookSchema = z.object({
    id: z.string(),
    title: z.string(),
    allTitles: z.record(z.string(), z.string()),
    // The values of BookFeatures, and any other feature that a book's meta.json lists.
    features: z.array(z.string()),
    // Whether the backend has a thumbnail for the book, which getThumbnail gives.
    hasThumbnail: z.boolean(),
    // When the backend last read the book's file. A frontend asks again for the thumbnail of a book that changed.
    modifiedAt: z.number(),
    // A book's meta.json and a shelf's file may have no tags.
    tags: z.array(z.string()).default([]),
});
export type Book = z.infer<typeof bookSchema>;

/** A shelf as the frontend sees it. Its `id` is the one in its .bloomshelf file. */
export const shelfSchema = z.object({
    id: z.string(),
    label: z.array(z.record(z.string(), z.string())),
    color: z.string(),
    // A book's meta.json and a shelf's file may have no tags.
    tags: z.array(z.string()).default([]),
});
export type Shelf = z.infer<typeof shelfSchema>;

export type BookOrShelf = Book | Shelf;

/**
 * A shelf has a label and a book has none. Both have an id in the frontend. Works for the frontend's items and a
 * backend's stored ones.
 */
export function isShelf<B extends object, S extends { label: unknown }>(
    bookOrShelf: B | S
): bookOrShelf is S {
    return "label" in bookOrShelf;
}

// If you update this enum, increment COLLECTION_FORMAT_VERSION in packages/mobile/src/models/BookCollection.ts
export enum BookFeatures {
    talkingBook = "talkingBook",
    blind = "blind",
    signLanguage = "signLanguage",
    motion = "motion",
    // Other possible unverified elements of meta.json.features:
    // quizzes = "quizzes",
    // otherInteractiveActivities = "other interactive activities"
}

/** Anything that a `bookshelf:` tag can put on a shelf: a book or a shelf, as the frontend or a backend holds it. */
export interface Tagged {
    tags?: string[];
}

/** A shelf, as the frontend or a backend holds it. */
export interface ShelfLike extends Tagged {
    id: string;
}

/**
 * Whether an item goes directly on a shelf. With no shelf, whether it goes at the top level, which holds the items
 * that name no shelf or a shelf that the collection does not have.
 */
export function goesOnShelf(
    item: Tagged,
    shelf: ShelfLike | undefined,
    shelves: ShelfLike[]
): boolean {
    const parentShelfId = getParentShelfId(item.tags);
    if (shelf) return shelf.id === parentShelfId;
    else
        return (
            !parentShelfId ||
            !shelves.some((shelf) => shelf.id === parentShelfId)
        );
}

/**
 * The tags of a book or shelf that a backend stored. They come from a book's meta.json or a shelf's file, which may
 * have none or something other than a list of strings, so anything else is read as no tags.
 */
export function tagsOf(tags: unknown): string[] {
    return Array.isArray(tags)
        ? tags.filter((tag): tag is string => typeof tag === "string")
        : [];
}

/** The id of the shelf that a `bookshelf:` tag names, or null when there is none. */
export function getParentShelfId(tags: unknown): string | null {
    const shelfTag = tagsOf(tags).find((tag) => tag.startsWith("bookshelf:"));
    return shelfTag ? shelfTag.replace(/^bookshelf:/, "") : null;
}

export function displayName(bookOrShelf: BookOrShelf): string {
    const language = currentLang();
    return isShelf(bookOrShelf)
        ? shelfDisplayName(bookOrShelf, language)
        : bookDisplayName(bookOrShelf, language);
}

function shelfDisplayName(shelf: Shelf, language: string): string {
    const label = shelf.label.find((aLabel) => !!aLabel[language]);
    return label ? label[language] : Object.values(shelf.label[0])[0];
}

function bookDisplayName(book: Book, language: string): string {
    const name = book.allTitles[language];
    return name ? name : book.title;
}

/** The books and shelves of a collection, as the frontend or a backend holds them. */
interface CollectionOf<B extends Tagged, S extends ShelfLike> {
    books: B[];
    shelves: S[];
}

// Only includes direct children of shelf
export function collectionForShelf<B extends Tagged, S extends ShelfLike>(
    shelf: ShelfLike | undefined,
    collection: CollectionOf<B, S>
): CollectionOf<B, S> {
    return {
        shelves: collection.shelves.filter((subShelf) =>
            goesOnShelf(subShelf, shelf, collection.shelves)
        ),
        books: collection.books.filter((book) =>
            goesOnShelf(book, shelf, collection.shelves)
        ),
    };
}

// Includes contents of sub-shelves
export function recursiveListForShelf<B extends Tagged, S extends ShelfLike>(
    shelf: S,
    collection: CollectionOf<B, S>
): (B | S)[] {
    const shelfCollection = collectionForShelf(shelf, collection);
    const extendedList = shelfCollection.shelves.reduce(
        (list, shelf) => list.concat(recursiveListForShelf(shelf, collection)),
        [] as (B | S)[]
    );
    return [shelf, ...shelfCollection.books, ...extendedList];
}

/**
 * The shelves and books directly on a shelf, or at the top level, sorted by the name that the user sees. The
 * backend has already left out duplicate books (see removeDuplicateBooks in src/books/storedCollection.ts).
 */
export function sortedListForShelf(
    shelf: Shelf | undefined,
    collection: BookCollection
): BookOrShelf[] {
    const shelfCollection = collectionForShelf(shelf, collection);
    const list = (shelfCollection.shelves as BookOrShelf[]).concat(
        shelfCollection.books
    );
    return list.sort((a, b) => displayName(a).localeCompare(displayName(b)));
}
