import AsyncStorage from "@react-native-async-storage/async-storage";
import {
    BookCollection,
    BookCollectionWithNewBook,
    emptyBookCollection,
} from "@shared/models/BookCollection";
import {
    Book,
    BookOrShelf,
    Shelf,
    isShelf,
    recursiveListForShelf,
} from "@shared/models/BookOrShelf";
import { File } from "expo-file-system";
import * as BookStorage from "../storage/BookStorage";
import * as BRAnalytics from "../util/BRAnalytics";
import { castUnknownErrorToString, logError } from "../util/ErrorLog";
import { isBookFile, isShelfFile } from "../util/FileUtil";

const KEY_PREFIX = "bloomreader.books.";
const BOOK_LIST_KEY = KEY_PREFIX + "books";
const SHELF_LIST_KEY = KEY_PREFIX + "shelves";
export const COLLECTION_FORMAT_VERSION = "4";

export function syncCollectionAndFetch(): Promise<BookCollection> {
    return changeCollection(async () => {
        let collection = await getBookCollection();
        collection = await syncPublicDirs(collection);
        await writeCollection(collection);
        return collection;
    });
}

export function importBookToCollection(
    filepath: string,
    importMethod: BRAnalytics.AddedBooksMethod | null
): Promise<BookCollectionWithNewBook> {
    return changeCollection(async () => {
        const collection = await getBookCollection();
        const book = await BookStorage.importBookFile(filepath);
        collection.books = collection.books.filter(
            (b) => b.filepath !== filepath
        ); // Remove any existing copy
        collection.books.push(book);
        await writeCollection(collection);

        if (importMethod) BRAnalytics.addedBooks(importMethod, [book.title]);
        return {
            ...collection,
            newBook: book,
        };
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
        const oldBookList = (await readList(BOOK_LIST_KEY)) as Book[];
        const newBookList: Book[] = [];
        for (let i = 0; i < oldBookList.length; ++i) {
            newBookList.push(
                await BookStorage.importBookFile(oldBookList[i].filepath)
            );
        }
        await writeCollection({
            books: newBookList,
            shelves: (await readList(SHELF_LIST_KEY)) as Shelf[],
        });
    });
}

export function deleteBookOrShelf(
    bookOrShelf: BookOrShelf
): Promise<BookCollection> {
    return changeCollection(async () => {
        const collection = await getBookCollection();
        const toDelete = itemsToDelete(bookOrShelf, collection);
        BookStorage.deleteBooksAndShelves(toDelete);
        collection.books = collection.books.filter(
            (b) => !toDelete.some((item) => item.filepath === b.filepath)
        );
        collection.shelves = collection.shelves.filter(
            (s) => !toDelete.some((item) => isShelf(item) && item.id === s.id)
        );
        await writeCollection(collection);
        return collection;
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

function addToCollection(
    collection: BookCollection,
    newItems: BookCollection
): BookCollection {
    const books = newItems.books.reduce(
        (combinedBooks, newBook) => [
            ...combinedBooks.filter((b) => b.filepath !== newBook.filepath),
            newBook,
        ],
        collection.books
    );
    const shelves = newItems.shelves.reduce(
        (combinedShelves, newShelf) => [
            ...combinedShelves.filter((s) => s.id !== newShelf.id),
            newShelf,
        ],
        collection.shelves
    );
    return { books, shelves };
}

function itemsToDelete(
    item: BookOrShelf,
    collection: BookCollection
): BookOrShelf[] {
    if (isShelf(item)) return recursiveListForShelf(item, collection);
    else return [item];
}

async function syncPublicDirs(
    collection: BookCollection
): Promise<BookCollection> {
    const files = await BookStorage.getPublicDirFiles();
    collection = removeMissingFilesFromCollection(collection, files);
    collection = await addNewOrUpdatedFilesToCollection(collection, files);
    return collection;
}

function removeMissingFilesFromCollection(
    collection: BookCollection,
    filePaths: string[]
): BookCollection {
    const privateDirs = BookStorage.privateStorageDirs();
    // Filter to keep item if from public dir OR if listed among current files
    const notRemovedFilter = (item: BookOrShelf) =>
        privateDirs.some((dirPath) => item.filepath.startsWith(dirPath)) ||
        filePaths.some((filePath) => filePath === item.filepath);

    return {
        books: collection.books.filter(notRemovedFilter),
        shelves: collection.shelves.filter(notRemovedFilter),
    };
}

async function addNewOrUpdatedFilesToCollection(
    collection: BookCollection,
    filePaths: string[]
): Promise<BookCollection> {
    console.log(
        "addNewOrUpdatedFilesToCollection: " + JSON.stringify(filePaths)
    );
    const booksAndShelves = (collection.books as BookOrShelf[]).concat(
        collection.shelves
    );
    const newItems = emptyBookCollection();
    for (let i = 0; i < filePaths.length; ++i) {
        const filePath = filePaths[i];
        const existing = booksAndShelves.find(
            (item) => item.filepath === filePath
        );
        const fileInfo = new File(filePath).info();
        if (
            existing &&
            fileInfo.exists &&
            fileInfo.modificationTime &&
            fileInfo.modificationTime === existing.modifiedAt
        )
            continue;
        if (isBookFile(filePath))
            newItems.books.push(await BookStorage.importBookFile(filePath));
        else if (isShelfFile(filePath))
            newItems.shelves.push(await BookStorage.importShelfFile(filePath));
    }
    return addToCollection(collection, newItems);
}

export async function getBookCollection(): Promise<BookCollection> {
    return {
        books: (await readList(BOOK_LIST_KEY)) as Book[],
        shelves: (await readList(SHELF_LIST_KEY)) as Shelf[],
    };
}

async function writeCollection(collection: BookCollection): Promise<void> {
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

type CollectionListener = (collection: BookCollection) => void;
const listeners = new Set<CollectionListener>();

// The collection as last written, empty until the first write.
let currentCollection: BookCollection = emptyBookCollection();

/**
 * Returns the collection as last written. It is the same object until the collection changes, as
 * useSyncExternalStore requires.
 */
export function getCurrentCollection(): BookCollection {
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

async function readList(key: string): Promise<BookOrShelf[]> {
    const listJson = await AsyncStorage.getItem(key);
    return listJson ? JSON.parse(listJson) : [];
}

async function writeList(key: string, list: object[]): Promise<void> {
    await AsyncStorage.setItem(key, JSON.stringify(list));
}
