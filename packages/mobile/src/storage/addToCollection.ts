import type { BookMeta } from "bloom-reader-shared/books/bookMeta";
import { openedFileKind } from "bloom-reader-shared/books/openedFiles";
import { bookForFrontend, shelfForFrontend } from "bloom-reader-shared/books/storedCollection";
import type { BookOrShelf } from "bloom-reader-shared/models/BookOrShelf";
import { bookIdFor } from "../api/bookIds";
import {
    importBookToCollection,
    importShelfToCollection,
} from "../models/BookCollection";

/**
 * Puts a book or shelf file in the books folder into the collection, as its name says it is (see openedFileKind), and
 * gives the item as the frontend sees it once it is in the collection. A book comes with its meta.json.
 */
export async function addFile(path: string): Promise<{ item: BookOrShelf; meta?: BookMeta }> {
    if (openedFileKind(path) === "shelf") {
        return { item: shelfForFrontend(await importShelfToCollection(path)) };
    }
    const { newBook, meta } = await importBookToCollection(path);
    return { item: bookForFrontend(newBook, bookIdFor(newBook.filepath)), meta };
}
