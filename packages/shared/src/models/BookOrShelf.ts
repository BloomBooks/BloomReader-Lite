import { z } from "zod";
import { naturalCompare } from "../books/naturalCompare";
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
    /**
     * True for a file that the backend reads where it lies, outside the app's own books folder, such as a book on an SD
     * card. The user may not delete it, as the existing Bloom Reader lets no one delete a book outside its own folder.
     */
    readInPlace: z.boolean().optional(),
});
export type Book = z.infer<typeof bookSchema>;

/** A shelf as the frontend sees it. Its `id` is the one in its .bloomshelf file. */
export const shelfSchema = z.object({
    id: z.string(),
    label: z.array(z.record(z.string(), z.string())),
    /** The name of its file without `.bloomshelf`, which names the shelf when its label has no suitable language. */
    name: z.string(),
    /** The `title` in its file, if any, which its row shows and sorts by in place of its name. */
    title: z.string().optional(),
    /** A hex colour without "#", as in its file: RRGGBB, or AARRGGBB as Android reads eight digits. */
    color: z.string(),
    // A book's meta.json and a shelf's file may have no tags.
    tags: z.array(z.string()).default([]),
    /**
     * True for a file that the backend reads where it lies, outside the app's own books folder, such as a book on an SD
     * card. The user may not delete it, as the existing Bloom Reader lets no one delete a book outside its own folder.
     */
    readInPlace: z.boolean().optional(),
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
 * Whether an item goes directly on a shelf: whether one of its `bookshelf:` tags names the shelf. With no shelf,
 * whether it goes at the top level, which holds the items whose tags name no shelf that the collection has. As in the
 * existing Bloom Reader, an item tagged for two shelves goes on both.
 */
export function goesOnShelf(
    item: Tagged,
    shelf: ShelfLike | undefined,
    shelves: ShelfLike[]
): boolean {
    const shelfIds = shelfIdsOf(item.tags);
    if (shelf) return shelfIds.includes(shelf.id);
    else return !shelves.some((aShelf) => shelfIds.includes(aShelf.id));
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

/** The ids of the shelves that an item's `bookshelf:<id>` tags name, each trimmed, as the existing Bloom Reader reads them. */
function shelfIdsOf(tags: unknown): string[] {
    return tagsOf(tags)
        .filter((tag) => tag.startsWith("bookshelf:"))
        .map((tag) => tag.slice("bookshelf:".length).trim());
}

/**
 * The name that a row shows and the list sorts by: a book's title, or a shelf's `title` when its file has one, else its
 * name in `language` (see shelfName), as the existing Bloom Reader's rows do.
 */
export function displayName(
    bookOrShelf: BookOrShelf,
    language: string = currentLang()
): string {
    if (!isShelf(bookOrShelf)) return bookOrShelf.title;
    return bookOrShelf.title || shelfName(bookOrShelf, language);
}

/**
 * A shelf's name, chosen as the existing Bloom Reader chooses it: the first label in `language`, the device's language,
 * or else the last label in English, or else the name of the shelf's file. The language is compared by its language
 * subtag only, as Android's `Locale.getLanguage()` gives it.
 */
export function shelfName(shelf: Shelf, language: string = currentLang()): string {
    language = language.split("-")[0];
    let name: string | undefined;
    for (const label of shelf.label) {
        if (typeof label[language] === "string") return label[language];
        if (typeof label.en === "string") name = label.en;
    }
    return name ?? shelf.name;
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

/**
 * The shelf, and everything on it and on the shelves inside it at any depth, each once. Shelves whose tags put each
 * inside the other are each listed once rather than without end.
 */
export function recursiveListForShelf<B extends Tagged, S extends ShelfLike>(
    shelf: S,
    collection: CollectionOf<B, S>
): (B | S)[] {
    const list: (B | S)[] = [];
    const addShelf = (aShelf: S) => {
        if (list.includes(aShelf)) return;
        list.push(aShelf);
        const onShelf = collectionForShelf(aShelf, collection);
        for (const book of onShelf.books)
            if (!list.includes(book)) list.push(book);
        onShelf.shelves.forEach(addShelf);
    };
    addShelf(shelf);
    return list;
}

/**
 * The shelves and books directly on a shelf, or at the top level, sorted together by the name that the user sees,
 * as the existing Bloom Reader sorts them. Books with the same name keep the order that the backend gave them, which is
 * the order of their files' paths (see collectionForFrontend), as the existing Bloom Reader orders them, and so do
 * shelves. A shelf comes before a book of the same name.
 */
export function sortedListForShelf(
    shelf: Shelf | undefined,
    collection: BookCollection,
    language: string = currentLang()
): BookOrShelf[] {
    const shelfCollection = collectionForShelf(shelf, collection);
    const list = (shelfCollection.shelves as BookOrShelf[]).concat(
        shelfCollection.books
    );
    // The position breaks ties itself, because the sort of Chrome before 70, which the app still supports, is not
    // stable.
    return list
        .map((item, position) => ({ item, position, name: displayName(item, language) }))
        .sort((a, b) => naturalCompare(a.name, b.name) || a.position - b.position)
        .map(({ item }) => item);
}
