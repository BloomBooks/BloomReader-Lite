import { createBookStorage } from "bloom-reader-shared/backend/bookStorage";
import { Directory, File } from "expo-file-system";
import { Locations } from "../constants/Locations";
import { ensureFolder, extension, isBookFile, isShelfFile, modifiedAt, safeUnlink } from "../util/FileUtil";
import { readBookEntries, unzipBook } from "./bookEntries";
import { sdCardBooks } from "./sdCard";

export const OPEN_BOOK_DIR = Locations.OpenBookFolder;

/** The app's book files (see createBookStorage). */
export const {
    importBookFile,
    checkBookFile,
    bookInstanceIdOf,
    checkShelfFile,
    importShelfFile,
    openBookForReading,
    deleteBooksAndShelves,
} = createBookStorage({
    thumbsFolder: Locations.ThumbsFolder,
    openBookFolder: OPEN_BOOK_DIR,
    readBook: readBookEntries,
    unzip: unzipBook,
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

/**
 * A data: URL of a thumbnail, which the WebView can show wherever the thumbnail is stored. On iOS the WebView may read
 * no file outside the cache folder, and thumbnails are in the documents folder.
 */
export async function thumbnailUrl(thumbPath: string): Promise<string> {
    const data = await new File(thumbPath).base64();
    return `data:image/${extension(thumbPath)};base64,${data}`;
}
