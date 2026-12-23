import type { BookMeta } from "../books/bookMeta";
import {
    asStoredPaths,
    emptyStoredCollection,
    isUpToDate,
    itemsToDelete,
    mergeIntoCollection,
    parseStoredBooks,
    parseStoredShelves,
    StoredBook,
    StoredBookOrShelf,
    StoredCollection,
    StoredShelf,
    withoutItems,
    withoutMissingFiles,
} from "../books/storedCollection";
import { isBookFile, isShelfFile } from "../util/FileUtil";
import type { KeyValueStorage } from "../util/keyValueStorage";
import { serialQueue } from "../util/serialQueue";
import type { BookStorage } from "./bookStorage";
import { errorWithStack } from "./errorLog";

const KEY_PREFIX = "bloomreader.books.";
const BOOK_LIST_KEY = KEY_PREFIX + "books";
const SHELF_LIST_KEY = KEY_PREFIX + "shelves";

/** What the collection needs from the device. Tests give it a fake. Paths are file:// URLs, or content:// URIs on Android. */
export type CollectionDevice = Pick<BookStorage, "importBookFile" | "importShelfFile" | "deleteBooksAndShelves"> & {
    /** Keeps the lists of books and shelves. */
    storage: KeyValueStorage;
    /** The book and shelf files that the collection lists: those in the books folder first, then any read in place. */
    bookFolderFiles: () => Promise<string[]>;
    /** When a file last changed, in milliseconds since 1970, 0 when the device cannot tell, or undefined when there is none. */
    modifiedAt: (path: string) => number | undefined;
    /** Whether a file is read where it lies, outside the books folder, such as on an SD card, so that the app never deletes it. */
    isReadInPlace: (path: string) => boolean;
    /** Deletes a file. */
    remove: (path: string) => void;
    logError: (message: string) => void;
};

interface StoredCollectionWithNewBook extends StoredCollection {
    newBook: StoredBook;
    /** The new book's meta.json, for what the collection does not store. */
    meta: BookMeta;
}

/**
 * Whether a change is stored and told to the listeners now, or waits for saveCollection, so that many changes made
 * together are stored and told once.
 */
export type SaveWhen = "now" | "later";

type CollectionListener = (collection: StoredCollection) => void;

/**
 * The books and shelves that the app holds: the stored record of them, the sync that makes the record agree with the
 * books folder, and each change to it. A backend makes one, for as long as it runs.
 */
export function createBookCollection(d: CollectionDevice) {
    /**
     * Runs each change to the stored collection only after the one before it has finished.
     * Each change reads the stored collection and writes it back, so two that overlapped would lose one of them.
     */
    const changeCollection = serialQueue();

    const listeners = new Set<CollectionListener>();

    // The collection as last changed, empty until loadStoredCollection or the first change.
    let currentCollection: StoredCollection = emptyStoredCollection();
    // Whether the current collection has changes that are neither stored nor told to the listeners (see SaveWhen).
    let hasUnsavedChanges = false;

    /**
     * Makes the stored collection the current one, so that the book list's first answer has the books that the app knew
     * when it last ran, before syncCollectionAndFetch has read the books folders.
     */
    function loadStoredCollection(): Promise<void> {
        return changeCollection(async () => {
            currentCollection = await getBookCollection();
        });
    }

    function syncCollectionAndFetch(): Promise<StoredCollection> {
        return changeCollection(async () => {
            let collection = await getBookCollection();
            collection = await syncWithBookFolders(collection);
            await writeCollection(collection);
            return collection;
        });
    }

    /** Stores the changes made with "later", if there are any that no later change has stored, and tells the listeners. */
    function saveCollection(): Promise<void> {
        return changeCollection(async () => {
            if (hasUnsavedChanges) await writeCollection(currentCollection);
        });
    }

    /** Reads a book file into the collection, and gives the collection with the book, once it is stored. */
    function importBookToCollection(
        filepath: string,
        save: SaveWhen = "now"
    ): Promise<StoredCollectionWithNewBook> {
        return changeCollection(async () => {
            const stored = await getBookCollection();
            // The caller may spell the path of a file that the collection holds in another way, which would list it twice.
            const path = asStoredPaths([filepath], stored)[0];
            const { book, meta } = await d.importBookFile(path);
            const collection = mergeIntoCollection(stored, {
                books: [book],
                shelves: [],
            });
            await writeCollection(collection, save);
            return { ...collection, newBook: book, meta };
        });
    }

    /**
     * Reads a shelf file into the collection, in place of a shelf with the same id, and gives the shelf as stored. The
     * file of the shelf it replaces is deleted, so that the old copy does not come back when the folder is next read,
     * unless it is read in place on an SD card, as the existing Bloom Reader deletes nothing outside its own folder.
     */
    function importShelfToCollection(filepath: string, save: SaveWhen = "now"): Promise<StoredShelf> {
        return changeCollection(async () => {
            const stored = await getBookCollection();
            const shelf = await d.importShelfFile(
                asStoredPaths([filepath], stored)[0]
            );
            stored.shelves
                .filter((s) => s.id === shelf.id && s.filepath !== shelf.filepath && !d.isReadInPlace(s.filepath))
                .forEach((old) => d.remove(old.filepath));
            await writeCollection(
                mergeIntoCollection(stored, { books: [], shelves: [shelf] }),
                save
            );
            return shelf;
        });
    }

    /**
     * Deletes a book, or a shelf and what is on it. The books and shelves that are read in place, on an SD card, stay, as
     * the existing Bloom Reader deletes nothing outside its own folder.
     */
    function deleteBookOrShelf(
        bookOrShelf: StoredBookOrShelf
    ): Promise<StoredCollection> {
        return changeCollection(async () => {
            const collection = await getBookCollection();
            const toDelete = itemsToDelete(bookOrShelf, collection).filter((item) => !d.isReadInPlace(item.filepath));
            await d.deleteBooksAndShelves(toDelete);
            const remaining = withoutItems(collection, toDelete);
            await writeCollection(remaining);
            return remaining;
        });
    }

    /**
     * Makes the stored collection agree with the books folders, which are the truth: it drops the items whose files are
     * gone, and reads the files that it lacks or that have changed.
     */
    async function syncWithBookFolders(
        collection: StoredCollection
    ): Promise<StoredCollection> {
        const files = asStoredPaths(
            await d.bookFolderFiles(),
            collection
        );
        return collectionFromFolderFiles(collection, files);
    }

    // Returns the collection with only the items whose files are listed and readable, read again where changed.
    async function collectionFromFolderFiles(
        collection: StoredCollection,
        filePaths: string[]
    ): Promise<StoredCollection> {
        console.log(
            "collectionFromFolderFiles: " + JSON.stringify(filePaths)
        );
        // The app's own folder now holds every book, so each file is looked up in a map, not by a search of the list.
        const itemsByPath = new Map<string, StoredBookOrShelf>(
            [...collection.books, ...collection.shelves].map((item) => [
                item.filepath,
                item,
            ])
        );
        const newItems = emptyStoredCollection();
        const unreadable = new Set<string>();
        for (const filePath of filePaths) {
            const existing = itemsByPath.get(filePath);
            if (isUpToDate(existing, d.modifiedAt(filePath))) continue;
            try {
                if (isBookFile(filePath))
                    newItems.books.push((await d.importBookFile(filePath)).book);
                else if (isShelfFile(filePath))
                    newItems.shelves.push(
                        await d.importShelfFile(filePath)
                    );
            } catch (err) {
                // One file that cannot be read must not keep the others out of the list. Like the existing Bloom
                // Reader, the list leaves it out, even when an older copy of it was listed.
                unreadable.add(filePath);
                d.logError(`Could not read ${filePath}: ${errorWithStack(err)}`);
            }
        }
        // The books folder's files are listed before the SD card's, so its copy of a shelf is merged first and keeps its
        // place over the card's copy, at every start (see mergeIntoCollection).
        return mergeIntoCollection(
            withoutMissingFiles(
                collection,
                filePaths.filter((path) => !unreadable.has(path))
            ),
            newItems,
            d.isReadInPlace
        );
    }

    async function getBookCollection(): Promise<StoredCollection> {
        if (hasUnsavedChanges) return currentCollection;
        return {
            books: await readList(BOOK_LIST_KEY, parseStoredBooks, currentCollection.books),
            shelves: await readList(SHELF_LIST_KEY, parseStoredShelves, currentCollection.shelves),
        };
    }

    async function writeCollection(collection: StoredCollection, when: SaveWhen = "now"): Promise<void> {
        if (when === "later") {
            currentCollection = collection;
            hasUnsavedChanges = true;
            return;
        }
        try {
            await Promise.all([
                writeList(BOOK_LIST_KEY, collection.books),
                writeList(SHELF_LIST_KEY, collection.shelves),
            ]);
        } catch (err) {
            d.logError("Could not save the book collection: " + errorWithStack(err));
        }
        // Even when saving failed, the collection in memory is the one to show.
        currentCollection = collection;
        hasUnsavedChanges = false;
        for (const listener of listeners) listener(collection);
    }

    /** Returns the collection as last changed. */
    function getCurrentCollection(): StoredCollection {
        return currentCollection;
    }

    /**
     * Calls the listener with the new collection each time the collection changes, whatever changed it.
     * Returns the function that stops the calls.
     */
    function subscribeToCollectionChanges(
        listener: CollectionListener
    ): () => void {
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    }

    /**
     * The list stored under a key, empty when there is none. A device's storage may fail to read a value back, and a
     * value may be damaged. Neither may keep the books out of the list, so the list in memory, which is empty as the app
     * starts, then takes its place, and syncCollectionAndFetch adds what it lacks from the books folders.
     */
    async function readList<T extends StoredBookOrShelf>(
        key: string,
        parse: (text: string) => T[],
        inMemory: T[]
    ): Promise<T[]> {
        try {
            const listJson = await d.storage.getItem(key);
            return listJson ? parse(listJson) : [];
        } catch (err) {
            d.logError(`Could not read ${key}: ${errorWithStack(err)}`);
            return inMemory;
        }
    }

    async function writeList(key: string, list: object[]): Promise<void> {
        await d.storage.setItem(key, JSON.stringify(list));
    }

    return {
        loadStoredCollection,
        syncCollectionAndFetch,
        saveCollection,
        importBookToCollection,
        importShelfToCollection,
        deleteBookOrShelf,
        getCurrentCollection,
        subscribeToCollectionChanges,
    };
}

export type BookCollectionStore = ReturnType<typeof createBookCollection>;
