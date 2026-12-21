import type { BookMeta } from "@shared/books/bookMeta";
import { bookForFrontend, shelfForFrontend } from "@shared/books/storedCollection";
import type { Book, Shelf } from "@shared/models/BookOrShelf";
import { bookIdFor } from "../api/bookIds";
import {
    importBookToCollection,
    importShelfToCollection,
} from "../models/BookCollection";

/**
 * Puts a book file in the books folder into the collection, and gives the book as the frontend sees it, with its
 * meta.json, once the book is in the collection.
 */
export async function addBookFile(path: string): Promise<{ book: Book; meta: BookMeta }> {
    const { newBook, meta } = await importBookToCollection(path);
    return { book: bookForFrontend(newBook, bookIdFor(newBook.filepath)), meta };
}

/** Puts a shelf file in the books folder into the collection, and gives the shelf as the frontend sees it. */
export async function addShelfFile(path: string): Promise<Shelf> {
    return shelfForFrontend(await importShelfToCollection(path));
}
