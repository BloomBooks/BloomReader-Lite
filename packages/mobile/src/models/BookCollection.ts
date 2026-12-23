import AsyncStorage from "@react-native-async-storage/async-storage";
import { createBookCollection } from "bloom-reader-shared/backend/bookCollection";
import * as BookStorage from "../storage/BookStorage";
import { isReadInPlace } from "../storage/sdCard";
import { logError } from "../util/ErrorLog";
import { modifiedAt, safeUnlink } from "../util/FileUtil";

/** The app's collection of books and shelves (see createBookCollection). */
export const {
    loadStoredCollection,
    syncCollectionAndFetch,
    saveCollection,
    importBookToCollection,
    importShelfToCollection,
    deleteBookOrShelf,
    getCurrentCollection,
    subscribeToCollectionChanges,
} = createBookCollection({
    storage: AsyncStorage,
    bookFolderFiles: BookStorage.getBookFolderFiles,
    modifiedAt,
    importBookFile: BookStorage.importBookFile,
    importShelfFile: BookStorage.importShelfFile,
    deleteBooksAndShelves: BookStorage.deleteBooksAndShelves,
    isReadInPlace: (path) => isReadInPlace(path),
    remove: safeUnlink,
    logError,
});
