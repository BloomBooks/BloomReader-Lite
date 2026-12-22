import { serialQueue } from "bloom-reader-shared/util/serialQueue";
import AsyncStorage from "@react-native-async-storage/async-storage";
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
} from "bloom-reader-shared/books/storedCollection";
import type { BookMeta } from "bloom-reader-shared/books/bookMeta";
import { File } from "expo-file-system";
import * as BookStorage from "../storage/BookStorage";
import { isReadInPlace } from "../storage/sdCard";
import { errorWithStack, logError } from "../util/ErrorLog";
import { isBookFile, isShelfFile, safeUnlink } from "../util/FileUtil";

const KEY_PREFIX = "bloomreader.books.";
const BOOK_LIST_KEY = KEY_PREFIX + "books";
const SHELF_LIST_KEY = KEY_PREFIX + "shelves";

interface StoredCollectionWithNewBook extends StoredCollection {
    newBook: StoredBook;
    /** The new book's meta.json, for what the collection does not store. */
    meta: BookMeta;
}

/**
 * Makes the stored collection the current one, so that the book list's first answer has the books that the app knew
 * when it last ran, before syncCollectionAndFetch has read the books folders.
 */
export function loadStoredCollection(): Promise<void> {
    return changeCollection(async () => {
        currentCollection = await getBookCollection();
    });
}

export function syncCollectionAndFetch(): Promise<StoredCollection> {
    return changeCollection(async () => {
        let collection = await getBookCollection();
        collection = await syncWithBookFolders(collection);
        await writeCollection(collection);
        return collection;
    });
}

/**
 * Whether a change is stored and told to the listeners now, or waits for saveCollection, so that many changes made
 * together are stored and told once.
 */
export type SaveWhen = "now" | "later";

/** Stores the changes made with "later", if there are any that no later change has stored, and tells the listeners. */
export function saveCollection(): Promise<void> {
    return changeCollection(async () => {
        if (hasUnsavedChanges) await writeCollection(currentCollection);
    });
}

/** Reads a book file into the collection, and gives the collection with the book, once it is stored. */
export function importBookToCollection(
    filepath: string,
    save: SaveWhen = "now"
): Promise<StoredCollectionWithNewBook> {
    return changeCollection(async () => {
        const stored = await getBookCollection();
        // The caller may spell the path of a file that the collection holds in another way, which would list it twice.
        const path = asStoredPaths([filepath], stored)[0];
        const { book, meta } = await BookStorage.importBookFile(path);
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
export function importShelfToCollection(filepath: string, save: SaveWhen = "now"): Promise<StoredShelf> {
    return changeCollection(async () => {
        const stored = await getBookCollection();
        const shelf = await BookStorage.importShelfFile(
            asStoredPaths([filepath], stored)[0]
        );
        stored.shelves
            .filter((s) => s.id === shelf.id && s.filepath !== shelf.filepath && !isReadInPlace(s.filepath))
            .forEach((old) => safeUnlink(old.filepath));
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
export function deleteBookOrShelf(
    bookOrShelf: StoredBookOrShelf
): Promise<StoredCollection> {
    return changeCollection(async () => {
        const collection = await getBookCollection();
        const toDelete = itemsToDelete(bookOrShelf, collection).filter((item) => !isReadInPlace(item.filepath));
        BookStorage.deleteBooksAndShelves(toDelete);
        const remaining = withoutItems(collection, toDelete);
        await writeCollection(remaining);
        return remaining;
    });
}

/**
 * Runs each change to the stored collection only after the one before it has finished.
 * Each change reads the stored collection and writes it back, so two that overlapped would lose one of them.
 */
const changeCollection = serialQueue();

/**
 * Makes the stored collection agree with the books folders, which are the truth: it drops the items whose files are
 * gone, and reads the files that it lacks or that have changed.
 */
async function syncWithBookFolders(
    collection: StoredCollection
): Promise<StoredCollection> {
    const files = asStoredPaths(
        await BookStorage.getBookFolderFiles(),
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
        const fileInfo = new File(filePath).info();
        if (
            isUpToDate(
                existing,
                fileInfo.exists ? fileInfo.modificationTime : undefined
            )
        )
            continue;
        try {
            if (isBookFile(filePath))
                newItems.books.push((await BookStorage.importBookFile(filePath)).book);
            else if (isShelfFile(filePath))
                newItems.shelves.push(
                    await BookStorage.importShelfFile(filePath)
                );
        } catch (err) {
            // One file that cannot be read must not keep the others out of the list. Like the existing Bloom
            // Reader, the list leaves it out, even when an older copy of it was listed.
            unreadable.add(filePath);
            logError(`Could not read ${filePath}: ${errorWithStack(err)}`);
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
        isReadInPlace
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
        logError("Could not save the book collection: " + errorWithStack(err));
    }
    // Even when saving failed, the collection in memory is the one to show.
    currentCollection = collection;
    hasUnsavedChanges = false;
    for (const listener of listeners) listener(collection);
}

type CollectionListener = (collection: StoredCollection) => void;
const listeners = new Set<CollectionListener>();

// The collection as last changed, empty until loadStoredCollection or the first change.
let currentCollection: StoredCollection = emptyStoredCollection();
// Whether the current collection has changes that are neither stored nor told to the listeners (see SaveWhen).
let hasUnsavedChanges = false;

/** Returns the collection as last changed. */
export function getCurrentCollection(): StoredCollection {
    return currentCollection;
}

/**
 * Calls the listener with the new collection each time the collection changes, whatever changed it.
 * Returns the function that stops the calls.
 */
export function subscribeToCollectionChanges(
    listener: CollectionListener
): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/**
 * The list stored under a key, empty when there is none. AsyncStorage may fail to read a value back, and a value may be
 * damaged. Neither may keep the books out of the list, so the list in memory, which is empty as the app starts, then
 * takes its place, and syncCollectionAndFetch adds what it lacks from the books folders.
 */
async function readList<T extends StoredBookOrShelf>(
    key: string,
    parse: (text: string) => T[],
    inMemory: T[]
): Promise<T[]> {
    try {
        const listJson = await AsyncStorage.getItem(key);
        return listJson ? parse(listJson) : [];
    } catch (err) {
        logError(`Could not read ${key}: ${errorWithStack(err)}`);
        return inMemory;
    }
}

async function writeList(key: string, list: object[]): Promise<void> {
    await AsyncStorage.setItem(key, JSON.stringify(list));
}
