import {
    BookMeta,
    bookFeatures,
    hasAudioSentences,
    parseBookMeta,
    storedBook,
} from "@shared/books/bookMeta";
import { htmlFileOfBook, htmlFileToRead } from "@shared/books/htmlFile";
import { isShelf } from "@shared/models/BookOrShelf";
import {
    parseShelfFile,
    StoredBook,
    StoredBookOrShelf,
    StoredShelf,
} from "@shared/books/storedCollection";
import { nameFromPath } from "@shared/util/FileUtil";
import { Directory, File } from "expo-file-system";
import { Platform } from "react-native";
import { unzip } from "react-native-zip-archive";
import { Locations } from "../constants/Locations";
import { castUnknownErrorToString, logError } from "../util/ErrorLog";
import {
    ensureFolder,
    extension,
    isBookFile,
    isShelfFile,
    listFileNames,
    nameifyPath,
    readExternalBloomDir,
    safeUnlink,
} from "../util/FileUtil";
import { Path } from "../util/Path";
// import { androidExternalStorageDirs } from "../native_modules/AndroidExternalStorageDirsModule";

const PRIVATE_BOOKS_DIR = Locations.BooksFolder;
const THUMBS_DIR = Locations.ThumbsFolder;
export const OPEN_BOOK_DIR = Path.join(Locations.CacheFolder, "currentbook"); // BR-Android uses "currentbook", BR-RN used "openBook";

/**
 * Caches the book's thumbnail and reads what the collection stores about it.
 * @param onMeta Is given the book's meta.json, for what the collection does not store.
 */
export async function importBookFile(
    filepath: string,
    onMeta?: (meta: BookMeta) => void
): Promise<StoredBook> {
    const tmpBookPath = await extractBookToTmp(filepath);
    try {
        const thumbPath = await saveThumbnail(tmpBookPath, filepath);
        const meta = parseBookMeta(
            await new File(tmpBookPath, "meta.json").text()
        );
        onMeta?.(meta);
        const features = await bookFeatures(meta, () => hasAudio(tmpBookPath));
        const fileInfo = new File(filepath).info();
        if (!fileInfo.exists) {
            throw new Error("File does not exist: " + filepath);
        }
        const modifiedAt = fileInfo.modificationTime ?? 0;
        return storedBook({ filepath, meta, features, thumbPath, modifiedAt });
    } finally {
        // Also when the book cannot be read, so that a bad book leaves no copy in the cache.
        safeUnlink(tmpBookPath);
    }
}

/**
 * Throws unless the file is a book that importBookFile can read and the reader can open: a zip with a meta.json that
 * parses, and the HTML file that opening a book looks for. It unzips the book into `unzipFolder`, which
 * no other book may use at the same time, and deletes it, so a file can be checked before it takes the place of a book.
 */
export async function checkBookFile(filepath: string, unzipFolder: string): Promise<void> {
    const tmpBookPath = await extractBookToTmp(filepath, unzipFolder);
    try {
        parseBookMeta(await new File(tmpBookPath, "meta.json").text());
        if (!htmlFileOfBook(listFileNames(tmpBookPath)))
            throw new Error("The book has no HTML file.");
    } finally {
        safeUnlink(tmpBookPath);
    }
}

/** Throws unless the file is a shelf that importShelfFile can read. */
export async function checkShelfFile(filepath: string): Promise<void> {
    parseShelfFile(await new File(filepath).text());
}

// Parses shelf file and return Shelf based on contents
export async function importShelfFile(filepath: string): Promise<StoredShelf> {
    const fileContents = parseShelfFile(await new File(filepath).text());
    const fileInfo = new File(filepath).info();
    if (!fileInfo.exists) {
        throw new Error("filepath does not exist: " + filepath);
    }
    const modifiedAt = fileInfo.modificationTime ?? 0;
    return { ...fileContents, filepath, modifiedAt };
}

async function storageDirs() {
    const dirs = [PRIVATE_BOOKS_DIR];
    if (Platform.OS === "android") {
        console.warn(
            "Skipping androidExternalStorageDirs, not implemented yet."
        );
        // dirs = dirs.concat(await androidExternalStorageDirs());
    }
    try {
        const oldBloomDirPath = await readExternalBloomDir();
        dirs.push(oldBloomDirPath);
    } catch (err) {
        // Permission refused
        logError({ logMessage: castUnknownErrorToString(err) });
    }
    return dirs;
}

/**
 * The book and shelf files in the books folders: the app's own, and any other that it can read. Each is the URL that
 * the folder's listing gives it.
 */
export async function getBookFolderFiles(): Promise<string[]> {
    return (await storageDirs()).flatMap((dirPath) => {
        const dir = new Directory(dirPath);
        if (!dir.exists) return [];
        return dir
            .list()
            .filter((entry) => entry instanceof File)
            .map((entry) => entry.uri)
            .filter((uri) => isBookFile(uri) || isShelfFile(uri));
    });
}

/**
 * From BloomReader-RN's corresponding version
 * @param bookFilePath: The path to the book. It must not contain "%" signs (e.g. percent-encoded URLs), or else react-native-zip-archive will throw an error.
 */
export async function openBookForReading(
    bookFilePath: string
): Promise<string> {
    //console.log("... in openBookForReading");
    safeUnlink(OPEN_BOOK_DIR);

    //console.log(`starting unzip from ${bookFilePath}\nto ${OPEN_BOOK_DIR}`);
    return unzip(bookFilePath, OPEN_BOOK_DIR);
}

let tempFileCount = 0;

/**
 * Calls `readBook` with a path to the book that has no percent signs. react-native-zip-archive throws an error when it is
 * given a percent-encoded URL, even a valid one, so such a book is copied to a temporary file that is deleted afterwards.
 * A book can be opened while a downloaded one is imported, so each copy has a file of its own.
 */
async function withPathWithoutPercent<T>(
    bookFilePath: string,
    readBook: (path: string) => Promise<T>
): Promise<T> {
    if (!bookFilePath.includes("%")) return readBook(bookFilePath);

    const tempPath = Path.join(Locations.CacheFolder, `temp-${++tempFileCount}.bloompub`);
    await new File(bookFilePath).copy(new File(tempPath), { overwrite: true });
    try {
        return await readBook(tempPath);
    } finally {
        safeUnlink(tempPath);
    }
}

export function safeOpenBookForReading(bookFilePath: string) {
    return withPathWithoutPercent(bookFilePath, openBookForReading);
}

/**
 * A data: URL of a thumbnail, which the WebView can show wherever the thumbnail is stored. On iOS the WebView may read
 * no file outside the cache folder, and thumbnails are in the documents folder.
 */
export async function thumbnailUrl(thumbPath: string): Promise<string> {
    const data = await new File(thumbPath).base64();
    return `data:image/${extension(thumbPath)};base64,${data}`;
}

/**
 * Corresponds to BloomReader-RN's util/getFeaturesList.ts::hasAudio()
 * @remarks Moved to BookStorage to avoid require cycle from BookStorage.ts -> getFeaturesList.ts -> BookStorage.ts
 */
async function hasAudio(tmpBookPath: string): Promise<boolean> {
    const audioDirPath = `${tmpBookPath}/audio`;
    const hasAudioFiles =
        new Directory(audioDirPath).exists &&
        listFileNames(audioDirPath).length > 0;
    // review: do we need this somewhat expensive further check? I don't think Bloom publishes audio that isn't used.
    const html = await fetchHtml(tmpBookPath);
    return hasAudioFiles && hasAudioSentences(html);
}

// export async function moveBook(): Promise<string> {
//     const fileList = await RNFS.readDir(OPEN_BOOK_DIR);
//     const htmlFile = fileList.find(entry => /\.html?$/.test(entry.name));
//     if (!htmlFile || !htmlFile.path) {
//       return "";
//     }
//     await RNFS.moveFile(htmlFile.path, OPEN_BOOK_DIR + "/openBook.htm");
//     return htmlFile.path;
//   }

// TODO: BookRead has a somewhat similar function already. Combine them?
export async function fetchHtml(bookDir = OPEN_BOOK_DIR): Promise<string> {
    const htmlFileName = htmlFileToRead(listFileNames(bookDir));

    if (!htmlFileName) {
        return "";
    }
    const htmPath = Path.join(bookDir, encodeURIComponent(htmlFileName));
    return new File(htmPath).text();
}

/**
 * Deletes each item's file and each book's thumbnail. It also deletes the unpacked copy of the book opened last, which
 * may be one of the deleted books; opening any book makes that copy again, so nothing is lost when it was another.
 */
export function deleteBooksAndShelves(items: StoredBookOrShelf[]) {
    items.forEach((item) => {
        safeUnlink(item.filepath);
        if (!isShelf(item) && item.thumbPath) safeUnlink(item.thumbPath);
    });
    safeUnlink(OPEN_BOOK_DIR);
}

//   export function openBookFolderPath(): string {
//     return OPEN_BOOK_DIR;
//   }

/** Unzips a book into `outPath`, or by default into a folder in the cache named for the book's file. */
function extractBookToTmp(inPath: string, outPath?: string): Promise<string> {
    return withPathWithoutPercent(inPath, (path) =>
        unzipTo(path, outPath ?? Path.join(Locations.CacheFolder, `${nameFromPath(path)}_FILES/`))
    );
}

async function unzipTo(inPath: string, outPath: string): Promise<string> {
    safeUnlink(outPath);
    try {
        return "file://" + (await unzip(inPath, outPath));
    } catch (e) {
        // The entries unzipped before the one that failed.
        safeUnlink(outPath);
        throw e;
    }
}

async function saveThumbnail(
    tmpBookPath: string,
    bookFilePath: string
): Promise<string | undefined> {
    const fileList = listFileNames(tmpBookPath);
    const thumbFilename = fileList.find((filename) =>
        filename.startsWith("thumbnail.")
    );
    if (thumbFilename) {
        ensureFolder(THUMBS_DIR);
        const extension = thumbFilename.slice(thumbFilename.lastIndexOf("."));
        const inPath = tmpBookPath + "/" + thumbFilename;
        const outPath =
            THUMBS_DIR +
            "/" +
            nameifyPath(bookFilePath).replace(/\.\w+$/, extension);
        await new File(inPath).move(new File(outPath), { overwrite: true });
        return outPath;
    }
}
