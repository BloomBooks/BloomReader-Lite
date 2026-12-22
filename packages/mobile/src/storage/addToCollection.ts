import type { BookMeta } from "bloom-reader-shared/books/bookMeta";
import { openedFileKind } from "bloom-reader-shared/books/openedFiles";
import { bookForFrontend, shelfForFrontend } from "bloom-reader-shared/books/storedCollection";
import type { BookOrShelf } from "bloom-reader-shared/models/BookOrShelf";
import { bookIdFor } from "../api/bookIds";
import {
    importBookToCollection,
    importShelfToCollection,
    saveCollection,
    type SaveWhen,
} from "../models/BookCollection";

/**
 * Puts a book or shelf file in the books folder into the collection, as its name says it is (see openedFileKind), and
 * gives the item as the frontend sees it once it is in the collection. A book comes with its meta.json.
 */
export async function addFile(
    path: string,
    save: SaveWhen = "now"
): Promise<{ item: BookOrShelf; meta?: BookMeta }> {
    if (openedFileKind(path) === "shelf") {
        return { item: shelfForFrontend(await importShelfToCollection(path, save)) };
    }
    const { newBook, meta } = await importBookToCollection(path, save);
    return { item: bookForFrontend(newBook, bookIdFor(newBook.filepath)), meta };
}

let changesTogether = 0;

/**
 * Runs a task that adds many files with addFileInTurn, so that the collection is stored, and the book list told of it,
 * once, when the task ends, also when it fails partway. Such a task may run within another.
 */
export async function asOneChange<T>(task: () => Promise<T>): Promise<T> {
    changesTogether++;
    try {
        return await task();
    } finally {
        if (--changesTogether === 0) await saveCollection();
    }
}

/** As addFile, but within asOneChange the collection is stored only when that ends. */
export function addFileInTurn(path: string) {
    return addFile(path, changesTogether ? "later" : "now");
}
