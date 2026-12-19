import { z } from "zod";
import { currentLang } from "../i18n/i18n";
import { nameFromPath } from "../util/FileUtil";
import type { BookCollection } from "./BookCollection";

// If you update this schema, increment COLLECTION_FORMAT_VERSION in BookCollection.ts
export const bookSchema = z.object({
    filepath: z.string(), // Used as the unique identifier
    title: z.string(),
    allTitles: z.record(z.string(), z.string()),
    // The values of BookFeatures, and any other feature that a book's meta.json lists.
    features: z.array(z.string()),
    thumbPath: z.string().optional(),
    modifiedAt: z.number(),
    // A book's meta.json and a shelf's file may have no tags.
    tags: z.array(z.string()).default([]),
});
export type Book = z.infer<typeof bookSchema>;

// If you update this schema, increment COLLECTION_FORMAT_VERSION in BookCollection.ts
export const shelfSchema = z.object({
    id: z.string(), // Used as the unique identifier
    label: z.array(z.record(z.string(), z.string())),
    color: z.string(),
    filepath: z.string(),
    modifiedAt: z.number(),
    // A book's meta.json and a shelf's file may have no tags.
    tags: z.array(z.string()).default([]),
});
export type Shelf = z.infer<typeof shelfSchema>;

export type BookOrShelf = Book | Shelf;

export function isShelf(bookOrShelf: BookOrShelf): bookOrShelf is Shelf {
    return !!(<Shelf>bookOrShelf).id;
}

// If you update this interface, increment COLLECTION_FORMAT_VERSION in BookCollection.ts
export enum BookFeatures {
    talkingBook = "talkingBook",
    blind = "blind",
    signLanguage = "signLanguage",
    motion = "motion",
    // Other possible unverified elements of meta.json.features:
    // quizzes = "quizzes",
    // otherInteractiveActivities = "other interactive activities"
}

export function goesOnShelf(
    item: BookOrShelf,
    shelf: Shelf | undefined,
    shelves: Shelf[]
): boolean {
    const parentShelfId = getParentShelfId(item.tags);
    if (shelf) return shelf.id === parentShelfId;
    else
        return (
            !parentShelfId ||
            !shelves.some((shelf) => shelf.id === parentShelfId)
        );
}

function getParentShelfId(tags: string[]): string | null {
    if (!tags) return null;
    const shelfTag = tags.find((tag) => tag.startsWith("bookshelf:"));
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

// Only includes direct children of shelf
export function collectionForShelf(
    shelf: Shelf | undefined,
    collection: BookCollection
): BookCollection {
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
export function recursiveListForShelf(
    shelf: Shelf,
    collection: BookCollection
): BookOrShelf[] {
    const shelfCollection = collectionForShelf(shelf, collection);
    const extendedList = shelfCollection.shelves.reduce(
        (list, shelf) => list.concat(recursiveListForShelf(shelf, collection)),
        [] as BookOrShelf[]
    );
    return [shelf, ...shelfCollection.books, ...extendedList];
}

export function sortedListForShelf(
    shelf: Shelf | undefined,
    collection: BookCollection
): BookOrShelf[] {
    const shelfCollection = collectionForShelf(shelf, collection);
    const list = (shelfCollection.shelves as BookOrShelf[]).concat(
        shelfCollection.books
    );
    const prunedList = removeDuplicateBooks(list);
    return prunedList.sort((a, b) =>
        displayName(a).localeCompare(displayName(b))
    );
}

// The book collection is sourced from multiple directories, and there may
// be duplicates between them. Only show the newest of two books with the same
// filename
function removeDuplicateBooks(items: BookOrShelf[]): BookOrShelf[] {
    return items.reduce((items, item) => {
        if (!isShelf(item)) {
            const duplicateIndex = items.findIndex(
                (i) => nameFromPath(i.filepath) === nameFromPath(item.filepath)
            );
            if (duplicateIndex >= 0) {
                const duplicate = items[duplicateIndex];
                const winner =
                    item.modifiedAt > duplicate.modifiedAt ? item : duplicate;
                items[duplicateIndex] = winner;
                return items;
            }
        }
        items.push(item);
        return items;
    }, [] as BookOrShelf[]);
}
