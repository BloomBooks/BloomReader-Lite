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
import { Directory, File } from "expo-file-system";
import { Locations } from "../constants/Locations";
import {
    ensureFolder,
    extension,
    isBookFile,
    isShelfFile,
    safeUnlink,
} from "../util/FileUtil";
import { BookEntries, readBookEntries, unzipBook } from "./bookEntries";
import { sdCardBooks } from "./sdCard";

const PRIVATE_BOOKS_DIR = Locations.BooksFolder;
const THUMBS_DIR = Locations.ThumbsFolder;
export const OPEN_BOOK_DIR = Locations.OpenBookFolder;

/**
 * Caches the book's thumbnail and reads what the collection stores about it. It gives the book's meta.json too, for
 * what the collection does not store.
 */
export function importBookFile(filepath: string): Promise<{ book: StoredBook; meta: BookMeta }> {
    return readBookEntries(filepath, async (entries) => {
        // As the existing Bloom Reader does when it loads its books, so that a damaged book is not listed.
        await entries.check();
        const thumbPath = await saveThumbnail(entries, filepath);
        const meta = parseBookMeta(await entries.text("meta.json"));
        const features = await bookFeatures(meta, () => hasAudio(entries));
        const fileInfo = new File(filepath).info();
        if (!fileInfo.exists) {
            throw new Error("File does not exist: " + filepath);
        }
        const modifiedAt = fileInfo.modificationTime ?? 0;
        return { book: storedBook({ filepath, meta, features, thumbPath, modifiedAt }), meta };
    });
}

/**
 * Throws unless the file is a book that the reader can open: a whole zip with the HTML file that opening a book looks
 * for. As in the existing Bloom Reader, its meta.json may be missing or unreadable (see parseBookMeta). It gives the
 * `bookInstanceId` in its meta.json, or undefined when it has none. A file can be checked before it takes the place of
 * a book. `unzipFolder` is for a book that must be unzipped (see readBookEntries).
 */
export function checkBookFile(filepath: string, unzipFolder: string): Promise<string | undefined> {
    return readBookEntries(
        filepath,
        async (entries) => {
            if (!htmlFileOfBook(topLevel(entries.names))) throw new Error("The book has no HTML file.");
            await entries.check();
            return parseBookMeta(await entries.text("meta.json")).bookInstanceId;
        },
        unzipFolder
    );
}

/**
 * The `bookInstanceId` in a book's meta.json, or undefined when it has none or the book cannot be read. `unzipFolder`
 * is for a book that must be unzipped (see readBookEntries).
 */
export async function bookInstanceIdOf(filepath: string, unzipFolder: string): Promise<string | undefined> {
    try {
        const json = await readBookEntries(filepath, (entries) => entries.text("meta.json"), unzipFolder);
        return parseBookMeta(json).bookInstanceId;
    } catch {
        return undefined;
    }
}

const topLevel = (names: string[]) => names.filter((name) => !name.includes("/"));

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

/** Unzips a book into the folder of the open book, in place of the book opened before, and gives the folder's path. */
export function openBookForReading(bookFilePath: string): Promise<string> {
    safeUnlink(OPEN_BOOK_DIR);
    return unzipBook(bookFilePath, OPEN_BOOK_DIR);
}

/**
 * A data: URL of a thumbnail, which the WebView can show wherever the thumbnail is stored. On iOS the WebView may read
 * no file outside the cache folder, and thumbnails are in the documents folder.
 */
export async function thumbnailUrl(thumbPath: string): Promise<string> {
    const data = await new File(thumbPath).base64();
    return `data:image/${extension(thumbPath)};base64,${data}`;
}

async function hasAudio(entries: BookEntries): Promise<boolean> {
    if (!entries.names.some((name) => name.startsWith("audio/"))) return false;
    // review: do we need this somewhat expensive further check? I don't think Bloom publishes audio that isn't used.
    const htmlFileName = htmlFileToRead(topLevel(entries.names));
    return hasAudioSentences((htmlFileName && (await entries.text(htmlFileName))) ?? "");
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

async function saveThumbnail(entries: BookEntries, bookFilePath: string): Promise<string | undefined> {
    const thumbFilename = topLevel(entries.names).find((name) => name.startsWith("thumbnail."));
    if (!thumbFilename) return undefined;
    ensureFolder(THUMBS_DIR);
    const thumbExtension = thumbFilename.slice(thumbFilename.lastIndexOf("."));
    const outPath = `${THUMBS_DIR}/${thumbnailName(bookFilePath)}${thumbExtension}`;
    await entries.save(thumbFilename, outPath);
    return outPath;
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
