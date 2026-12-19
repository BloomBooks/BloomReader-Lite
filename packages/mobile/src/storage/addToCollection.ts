import type { BookMeta } from "@shared/books/bookMeta";
import { bookForFrontend, shelfForFrontend } from "@shared/books/storedCollection";
import type { Book, Shelf } from "@shared/models/BookOrShelf";
import { bookIdFor } from "../api/bookIds";
import {
    importBookToCollection,
    importShelfToCollection,
} from "../models/BookCollection";

/**
 * Puts a book file in the books folder into the collection, and gives the book as the frontend sees it.
 * @param onAdded Is given the book's meta.json once the book is in the collection.
 */
export async function addBookFile(
    path: string,
    onAdded?: (meta: BookMeta) => void
): Promise<Book> {
    const { newBook } = await importBookToCollection(path, onAdded);
    return bookForFrontend(newBook, bookIdFor(newBook.filepath));
}

/** Puts a shelf file in the books folder into the collection, and gives the shelf as the frontend sees it. */
export async function addShelfFile(path: string): Promise<Shelf> {
    return shelfForFrontend(await importShelfToCollection(path));
}
