import { createBookStorage } from "bloom-reader-shared/backend/bookStorage";
import { Directory, File } from "expo-file-system";
import { Locations } from "../constants/Locations";
import { ensureFolder, isBookFile, isShelfFile, modifiedAt, safeUnlink } from "../util/FileUtil";
import { closeBook, openBook, readBookEntries } from "./bookEntries";
import { sdCardBooks } from "./sdCard";

/** The app's book files (see createBookStorage). */
export const {
    importBookFile,
    checkBookFile,
    bookInstanceIdOf,
    checkShelfFile,
    importShelfFile,
    openBookForReading,
    closeOpenBook,
    deleteBooksAndShelves,
} = createBookStorage({
    thumbsFolder: Locations.ThumbsFolder,
    openBookFolder: Locations.OpenBookFolder,
    readBook: readBookEntries,
    openBook,
    closeBook,
    readText: (path) => new File(path).text(),
    modifiedAt,
    ensureFolder,
    remove: safeUnlink,
});

/**
 * The book and shelf files in the app's books folder, and those on an SD card, which are read where they lie
 * (storage/sdCard.ts). Each is the URL that its folder's listing gives it. The books in the existing Bloom Reader's
 * `Bloom` folder come in through the search for lost books (storage/lostBooks.ts).
 */
export async function getBookFolderFiles(): Promise<string[]> {
    const dir = new Directory(Locations.BooksFolder);
    const own = dir.exists
        ? dir
              .list()
              .filter((entry) => entry instanceof File)
              .map((entry) => entry.uri)
              .filter((uri) => isBookFile(uri) || isShelfFile(uri))
        : [];
    return [...own, ...sdCardBooks.files()];
}
