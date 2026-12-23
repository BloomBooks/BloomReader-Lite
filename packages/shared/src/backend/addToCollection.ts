import type { BookMeta } from "../books/bookMeta";
import { openedFileKind } from "../books/openedFiles";
import { bookForFrontend, shelfForFrontend } from "../books/storedCollection";
import type { BookOrShelf } from "../models/BookOrShelf";
import type { BookCollectionStore, SaveWhen } from "./bookCollection";

/**
 * Adds files in the books folder to the collection.
 * @param bookIdFor The id by which the frontend names the book at a path.
 */
export function createAddToCollection(
    {
        importBookToCollection,
        importShelfToCollection,
        saveCollection,
    }: Pick<BookCollectionStore, "importBookToCollection" | "importShelfToCollection" | "saveCollection">,
    bookIdFor: (path: string) => string
) {
    /**
     * Puts a book or shelf file in the books folder into the collection, as its name says it is (see openedFileKind), and
     * gives the item as the frontend sees it once it is in the collection. A book comes with its meta.json.
     */
    async function addFile(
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
    async function asOneChange<T>(task: () => Promise<T>): Promise<T> {
        changesTogether++;
        try {
            return await task();
        } finally {
            if (--changesTogether === 0) await saveCollection();
        }
    }

    /** As addFile, but within asOneChange the collection is stored only when that ends. */
    function addFileInTurn(path: string) {
        return addFile(path, changesTogether ? "later" : "now");
    }

    return { addFile, asOneChange, addFileInTurn };
}
