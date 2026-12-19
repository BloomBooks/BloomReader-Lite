import AsyncStorage from "@react-native-async-storage/async-storage";
import {
    asStoredPaths,
    emptyStoredCollection,
    isUpToDate,
    itemsToDelete,
    mergeIntoCollection,
    StoredBook,
    StoredBookOrShelf,
    StoredCollection,
    StoredShelf,
    withoutItems,
    withoutMissingFiles,
} from "@shared/books/storedCollection";
import { File } from "expo-file-system";
import * as BookStorage from "../storage/BookStorage";
import * as BRAnalytics from "../util/BRAnalytics";
import { castUnknownErrorToString, logError } from "../util/ErrorLog";
import { isBookFile, isShelfFile, safeUnlink } from "../util/FileUtil";

const KEY_PREFIX = "bloomreader.books.";
const BOOK_LIST_KEY = KEY_PREFIX + "books";
const SHELF_LIST_KEY = KEY_PREFIX + "shelves";
// Change this when StoredBook or StoredShelf (packages/shared/src/books/storedCollection.ts) changes.
export const COLLECTION_FORMAT_VERSION = "4";

interface StoredCollectionWithNewBook extends StoredCollection {
    newBook: StoredBook;
}

export function syncCollectionAndFetch(): Promise<StoredCollection> {
    return changeCollection(async () => {
        let collection = await getBookCollection();
        collection = await syncWithBookFolders(collection);
        await writeCollection(collection);
        return collection;
    });
}

export function importBookToCollection(
    filepath: string,
    importMethod: BRAnalytics.AddedBooksMethod | null
): Promise<StoredCollectionWithNewBook> {
    return changeCollection(async () => {
        const stored = await getBookCollection();
        // The caller may spell the path of a file that the collection holds in another way, which would list it twice.
        const book = await BookStorage.importBookFile(
            asStoredPaths([filepath], stored)[0]
        );
        const collection = mergeIntoCollection(stored, {
            books: [book],
            shelves: [],
        });
        await writeCollection(collection);

        if (importMethod) BRAnalytics.addedBooks(importMethod, [book.title]);
        return {
            ...collection,
            newBook: book,
        };
    });
}

/**
 * Reads a shelf file into the collection, in place of a shelf with the same id, and gives the shelf as stored. The
 * file of the shelf it replaces is deleted, so that the old copy does not come back when the folder is next read.
 */
export function importShelfToCollection(filepath: string): Promise<StoredShelf> {
    return changeCollection(async () => {
        const stored = await getBookCollection();
        const shelf = await BookStorage.importShelfFile(
            asStoredPaths([filepath], stored)[0]
        );
        stored.shelves
            .filter((s) => s.id === shelf.id && s.filepath !== shelf.filepath)
            .forEach((old) => safeUnlink(old.filepath));
        await writeCollection(
            mergeIntoCollection(stored, { books: [], shelves: [shelf] })
        );
        return shelf;
    });
}

// export async function importBookDirToCollection(
//   srcDir: string
// ): Promise<BookCollection> {
//   const newItems = await BookStorage.importBooksDir(srcDir);
//   const collection = await getBookCollection();
//   const newCollection = addToCollection(collection, newItems);
//   writeCollection(newCollection);
//   BRAnalytics.addedBooks("FileIntent", newItems.books.map(b => b.title));
//   return newCollection;
// }

export async function updateBookListFormatIfNeeded(
    oldFormatVersion: string | null
): Promise<void> {
    console.log("oldFormatVersion: " + oldFormatVersion);
    if (oldFormatVersion === COLLECTION_FORMAT_VERSION) return;

    // TODO: This can take some time, so let the user know what we're up to (I18n key "UpdatingBookCollectionFormat").

    await changeCollection(async () => {
        const oldBookList = (await readList(BOOK_LIST_KEY)) as StoredBook[];
        const newBookList: StoredBook[] = [];
        for (let i = 0; i < oldBookList.length; ++i) {
            newBookList.push(
                await BookStorage.importBookFile(oldBookList[i].filepath)
            );
        }
        await writeCollection({
            books: newBookList,
            shelves: (await readList(SHELF_LIST_KEY)) as StoredShelf[],
        });
    });
}

export function deleteBookOrShelf(
    bookOrShelf: StoredBookOrShelf
): Promise<StoredCollection> {
    return changeCollection(async () => {
        const collection = await getBookCollection();
        const toDelete = itemsToDelete(bookOrShelf, collection);
        BookStorage.deleteBooksAndShelves(toDelete);
        const remaining = withoutItems(collection, toDelete);
        await writeCollection(remaining);
        return remaining;
    });
}

// The change that runs last; each new change waits for it.
let lastChange: Promise<unknown> = Promise.resolve();

/**
 * Runs each change to the stored collection only after the one before it has finished.
 * Each change reads the stored collection and writes it back, so two that overlapped would lose one of them.
 */
function changeCollection<T>(change: () => Promise<T>): Promise<T> {
    const result = lastChange.then(change);
    // A change that fails must not stop the ones after it; its caller gets the error from result.
    lastChange = result.then(
        () => {},
        () => {}
    );
    return result;
}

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
                newItems.books.push(await BookStorage.importBookFile(filePath));
            else if (isShelfFile(filePath))
                newItems.shelves.push(
                    await BookStorage.importShelfFile(filePath)
                );
        } catch (err) {
            // One file that cannot be read must not keep the others out of the list. Like the existing Bloom
            // Reader, the list leaves it out, even when an older copy of it was listed.
            unreadable.add(filePath);
            logError({
                logMessage: `Could not read ${filePath}: ${castUnknownErrorToString(err)}`,
            });
        }
    }
    return mergeIntoCollection(
        withoutMissingFiles(
            collection,
            filePaths.filter((path) => !unreadable.has(path))
        ),
        newItems
    );
}

export async function getBookCollection(): Promise<StoredCollection> {
    return {
        books: (await readList(BOOK_LIST_KEY)) as StoredBook[],
        shelves: (await readList(SHELF_LIST_KEY)) as StoredShelf[],
    };
}

async function writeCollection(collection: StoredCollection): Promise<void> {
    console.log(
        "writeCollection called for collection: " + JSON.stringify(collection)
    );
    try {
        await Promise.all([
            writeList(BOOK_LIST_KEY, collection.books),
            writeList(SHELF_LIST_KEY, collection.shelves),
        ]);
    } catch (err) {
        logError({
            logMessage:
                "Could not save the book collection: " +
                castUnknownErrorToString(err),
        });
    }
    // Even when saving failed, the collection in memory is the one to show.
    currentCollection = collection;
    for (const listener of listeners) listener(collection);
}

type CollectionListener = (collection: StoredCollection) => void;
const listeners = new Set<CollectionListener>();

// The collection as last written, empty until the first write.
let currentCollection: StoredCollection = emptyStoredCollection();

/**
 * Returns the collection as last written. It is the same object until the collection changes, as
 * useSyncExternalStore requires.
 */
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

async function readList(key: string): Promise<StoredBookOrShelf[]> {
    const listJson = await AsyncStorage.getItem(key);
    return listJson ? JSON.parse(listJson) : [];
}

async function writeList(key: string, list: object[]): Promise<void> {
    await AsyncStorage.setItem(key, JSON.stringify(list));
}
