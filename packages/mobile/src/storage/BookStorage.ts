import {
    BookMeta,
    bookFeatures,
    hasAudioSentences,
    parseBookMeta,
    storedBook,
} from "bloom-reader-shared/books/bookMeta";
import { htmlFileOfBook, htmlFileToRead } from "bloom-reader-shared/books/htmlFile";
import { isShelf } from "bloom-reader-shared/models/BookOrShelf";
import {
    parseShelfFile,
    StoredBook,
    StoredBookOrShelf,
    StoredShelf,
} from "bloom-reader-shared/books/storedCollection";
import { nameFromPath } from "bloom-reader-shared/util/FileUtil";
import { Directory, File } from "expo-file-system";
import { unzip, unzipAssets } from "react-native-zip-archive";
import { Locations } from "../constants/Locations";
import {
    ensureFolder,
    extension,
    isBookFile,
    isShelfFile,
    listFileNames,
    safeUnlink,
} from "../util/FileUtil";
import { Path } from "../util/Path";
import { sdCardBooks } from "./sdCard";

const PRIVATE_BOOKS_DIR = Locations.BooksFolder;
const THUMBS_DIR = Locations.ThumbsFolder;
export const OPEN_BOOK_DIR = Locations.OpenBookFolder;

/**
 * Caches the book's thumbnail and reads what the collection stores about it. It gives the book's meta.json too, for
 * what the collection does not store.
 */
export async function importBookFile(
    filepath: string
): Promise<{ book: StoredBook; meta: BookMeta }> {
    const tmpBookPath = await extractBookToTmp(filepath);
    try {
        const thumbPath = await saveThumbnail(tmpBookPath, filepath);
        const meta = parseBookMeta(await metaJsonOf(tmpBookPath));
        const features = await bookFeatures(meta, () => hasAudio(tmpBookPath));
        const fileInfo = new File(filepath).info();
        if (!fileInfo.exists) {
            throw new Error("File does not exist: " + filepath);
        }
        const modifiedAt = fileInfo.modificationTime ?? 0;
        return { book: storedBook({ filepath, meta, features, thumbPath, modifiedAt }), meta };
    } finally {
        // Also when the book cannot be read, so that a bad book leaves no copy in the cache.
        safeUnlink(tmpBookPath);
    }
}

/** The text of an unzipped book's meta.json, or `undefined` when it has none. */
async function metaJsonOf(tmpBookPath: string): Promise<string | undefined> {
    const file = new File(tmpBookPath, "meta.json");
    return file.exists ? file.text() : undefined;
}

/**
 * Throws unless the file is a book that the reader can open: a zip with the HTML file that opening a book looks for.
 * As in the existing Bloom Reader, its meta.json may be missing or unreadable (see parseBookMeta). It gives the
 * `bookInstanceId` in its meta.json, or undefined when it has none. It unzips the book into `unzipFolder`, which no
 * other book may use at the same time, and deletes it, so a file can be checked before it takes the place of a book.
 */
export async function checkBookFile(filepath: string, unzipFolder: string): Promise<string | undefined> {
    const tmpBookPath = await extractBookToTmp(filepath, unzipFolder);
    try {
        if (!htmlFileOfBook(listFileNames(tmpBookPath)))
            throw new Error("The book has no HTML file.");
        return parseBookMeta(await metaJsonOf(tmpBookPath)).bookInstanceId;
    } finally {
        safeUnlink(tmpBookPath);
    }
}

/**
 * The `bookInstanceId` in a book's meta.json, or undefined when it has none or the book cannot be unzipped. It unzips
 * the book into `unzipFolder`, which no other book may use at the same time, and deletes it.
 */
export async function bookInstanceIdOf(filepath: string, unzipFolder: string): Promise<string | undefined> {
    let tmpBookPath: string;
    try {
        tmpBookPath = await extractBookToTmp(filepath, unzipFolder);
    } catch {
        return undefined;
    }
    try {
        return parseBookMeta(await metaJsonOf(tmpBookPath)).bookInstanceId;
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

/**
 * The book and shelf files in the app's books folder, and those on an SD card, which are read where they lie
 * (storage/sdCard.ts). Each is the URL that its folder's listing gives it. The books in the existing Bloom Reader's
 * `Bloom` folder come in through the search for lost books (storage/lostBooks.ts).
 */
export async function getBookFolderFiles(): Promise<string[]> {
    const dir = new Directory(PRIVATE_BOOKS_DIR);
    const own = dir.exists
        ? dir
              .list()
              .filter((entry) => entry instanceof File)
              .map((entry) => entry.uri)
              .filter((uri) => isBookFile(uri) || isShelfFile(uri))
        : [];
    return [...own, ...sdCardBooks.files()];
}

/** Whether a path is a content:// URI, such as a book on an SD card that the Storage Access Framework gives. */
const isContentUri = (path: string) => path.startsWith("content://");

/**
 * Unzips a book file into a folder. A content:// file, such as a book on an SD card that the Storage Access Framework
 * lets the app read, is read through Android's content resolver, which `unzipAssets` uses for such a URI.
 */
function unzipBook(bookFilePath: string, folder: string): Promise<string> {
    return isContentUri(bookFilePath) ? unzipAssets(bookFilePath, folder) : unzip(bookFilePath, folder);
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
    return unzipBook(bookFilePath, OPEN_BOOK_DIR);
}

let tempFileCount = 0;

/**
 * Calls `readBook` with a path to the book that has no percent signs. react-native-zip-archive throws an error when it is
 * given a percent-encoded URL, even a valid one, so such a book is copied to a temporary file that is deleted afterwards.
 * A book can be opened while a downloaded one is imported, so each copy has a file of its own. A content:// URI is
 * read through Android's content resolver, which takes it as it is.
 */
async function withPathWithoutPercent<T>(
    bookFilePath: string,
    readBook: (path: string) => Promise<T>
): Promise<T> {
    if (!bookFilePath.includes("%") || isContentUri(bookFilePath)) return readBook(bookFilePath);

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

/**
 * Unzips a book into `outPath`, or by default into a folder in the cache named for the book's file. A content:// URI,
 * whose name is percent-encoded, gets a folder of its own named without it.
 */
function extractBookToTmp(inPath: string, outPath?: string): Promise<string> {
    return withPathWithoutPercent(inPath, (path) => {
        const name = isContentUri(path) ? `content-${++tempFileCount}` : nameFromPath(path);
        return unzipTo(path, outPath ?? Path.join(Locations.CacheFolder, `${name}_FILES/`));
    });
}

async function unzipTo(inPath: string, outPath: string): Promise<string> {
    safeUnlink(outPath);
    try {
        return "file://" + (await unzipBook(inPath, outPath));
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
        const outPath = THUMBS_DIR + "/" + thumbnailName(bookFilePath) + extension;
        await new File(inPath).move(new File(outPath), { overwrite: true });
        return outPath;
    }
}

/**
 * The name, without an extension, of a book's cached thumbnail: a hash of the book's whole path or URI. A name made
 * from the path itself could hold "/" and ":", and could be longer than the 255 bytes that a file's name may have,
 * as a long title in a script of several bytes a letter is, once the folder's path is added.
 */
export function thumbnailName(bookFilePath: string): string {
    return hashOf(bookFilePath, FNV_OFFSET_BASIS) + hashOf(bookFilePath, FNV_PRIME);
}

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

// FNV-1a over the string's UTF-16 code units, from the given start, as 8 hex digits. Two different starts give 64
// bits, enough that no two books share a thumbnail.
function hashOf(text: string, start: number): string {
    let hash = start;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), FNV_PRIME);
    return (hash >>> 0).toString(16).padStart(8, "0");
}
