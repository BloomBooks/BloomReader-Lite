import { BookMeta, bookFeatures, hasAudioSentences, parseBookMeta, storedBook } from "../books/bookMeta";
import { htmlFileOfBook, htmlFileToRead } from "../books/htmlFile";
import { parseShelfFile, StoredBook, StoredBookOrShelf, StoredShelf } from "../books/storedCollection";
import { isShelf } from "../models/BookOrShelf";
import { fileIn } from "../util/Path";
import { serialQueue } from "../util/serialQueue";

/** The files in a book, each named as in the book's zip: `meta.json`, or `audio/a.mp3` for one in the audio folder. */
export type BookEntries = {
    /** The names of the files at the top of the book and in its audio folder. */
    names: string[];
    /** The text of a file, or undefined when the book has none of that name. */
    text: (name: string) => Promise<string | undefined>;
    /** Saves a file of the book at a path, in place of any file there. */
    save: (name: string, toPath: string) => Promise<void>;
    /** Throws unless every file in the book can be read. */
    check: () => Promise<void>;
};

/** What reading the book files needs from the device. Tests give it a fake. Paths are file:// URLs, or content:// URIs on Android. */
export type BookStorageDevice = {
    /** The folder of the books' cached thumbnails. */
    thumbsFolder: string;
    /** The folder that holds the files of the open book, in a folder of its own for each opening. */
    openBookFolder: string;
    /** Calls `read` with the files in a book. */
    readBook: <T>(bookPath: string, read: (book: BookEntries) => Promise<T>) => Promise<T>;
    /**
     * Opens a book to be read, and gives the names of its files. Until closeBook, the device answers each request for a
     * file of the book from `folder`, where it extracts the file from the book's zip the first time that it is asked for.
     * No other book is open then.
     */
    openBook: (bookPath: string, folder: string) => Promise<string[]>;
    /**
     * Closes the zip of the open book, if one is open, once no file is being extracted from it. Windows neither replaces
     * a file that is open nor lets go of its name.
     */
    closeBook: () => Promise<void>;
    readText: (path: string) => Promise<string>;
    /** When a file last changed, in milliseconds since 1970, 0 when the device cannot tell, or undefined when there is none. */
    modifiedAt: (path: string) => number | undefined;
    /** Makes a folder, if it is missing. */
    ensureFolder: (folder: string) => void;
    /** Deletes a file or folder. */
    remove: (path: string) => void;
};

const topLevel = (names: string[]) => names.filter((name) => !name.includes("/"));

/** The HTML file to open a book with, from the names of the book's files. Throws when it has none. */
function htmlFileIn(names: string[]): string {
    const htmlFile = htmlFileOfBook(topLevel(names));
    if (!htmlFile) throw new Error("The book has no HTML file.");
    return htmlFile;
}

/** An open book: the name of its folder in the device's `openBookFolder`, and the name of the HTML file to show. */
export type OpenedBook = { folderName: string; htmlFile: string };

/** Reads, checks, opens and deletes the files of books and shelves. */
export function createBookStorage(d: BookStorageDevice) {
    // One book is open at a time, so requests to open and close books run one after the other.
    const oneAtATime = serialQueue();
    // Each opening has a folder, and so URLs, of its own, so that no page shows a file of the book opened before. The
    // count starts at the time, so that a folder that an earlier run of the app left is not taken for this one's.
    let lastOpening = Date.now();

    /**
     * Caches the book's thumbnail and reads what the collection stores about it. It gives the book's meta.json too, for
     * what the collection does not store.
     */
    function importBookFile(filepath: string): Promise<{ book: StoredBook; meta: BookMeta }> {
        return d.readBook(filepath, async (entries) => {
            // As the existing Bloom Reader does when it loads its books, so that a damaged book is not listed.
            await entries.check();
            const thumbPath = await saveThumbnail(entries, filepath);
            const meta = parseBookMeta(await entries.text("meta.json"));
            const features = await bookFeatures(meta, () => hasAudio(entries));
            const modifiedAt = d.modifiedAt(filepath);
            if (modifiedAt === undefined) throw new Error("File does not exist: " + filepath);
            return { book: storedBook({ filepath, meta, features, thumbPath, modifiedAt }), meta };
        });
    }

    /**
     * Throws unless the file is a book that the reader can open: a whole zip with the HTML file that opening a book looks
     * for. As in the existing Bloom Reader, its meta.json may be missing or unreadable (see parseBookMeta). It gives the
     * `bookInstanceId` in its meta.json, or undefined when it has none. A file can be checked before it takes the place of
     * a book.
     */
    function checkBookFile(filepath: string): Promise<string | undefined> {
        return d.readBook(filepath, async (entries) => {
            htmlFileIn(entries.names);
            await entries.check();
            return parseBookMeta(await entries.text("meta.json")).bookInstanceId;
        });
    }

    /** The `bookInstanceId` in a book's meta.json, or undefined when it has none or the book cannot be read. */
    async function bookInstanceIdOf(filepath: string): Promise<string | undefined> {
        try {
            const json = await d.readBook(filepath, (entries) => entries.text("meta.json"));
            return parseBookMeta(json).bookInstanceId;
        } catch {
            return undefined;
        }
    }

    /** Throws unless the file is a shelf that importShelfFile can read. */
    async function checkShelfFile(filepath: string): Promise<void> {
        parseShelfFile(await d.readText(filepath));
    }

    // Parses shelf file and return Shelf based on contents
    async function importShelfFile(filepath: string): Promise<StoredShelf> {
        const fileContents = parseShelfFile(await d.readText(filepath));
        const modifiedAt = d.modifiedAt(filepath);
        if (modifiedAt === undefined) throw new Error("filepath does not exist: " + filepath);
        return { ...fileContents, filepath, modifiedAt };
    }

    /** Opens a book to be read, in place of the book opened before. The last book asked for is the one that stays open. */
    function openBookForReading(bookFilePath: string): Promise<OpenedBook> {
        return oneAtATime(async () => {
            await closeNow();
            const folderName = String(++lastOpening);
            try {
                const names = await d.openBook(bookFilePath, fileIn(d.openBookFolder, folderName));
                return { folderName, htmlFile: htmlFileIn(names) };
            } catch (e) {
                await closeNow();
                throw e;
            }
        });
    }

    async function closeNow(): Promise<void> {
        await d.closeBook();
        d.remove(d.openBookFolder);
    }

    /** Closes the open book, if one is open, and deletes the files extracted from it. */
    const closeOpenBook = () => oneAtATime(closeNow);

    async function hasAudio(entries: BookEntries): Promise<boolean> {
        if (!entries.names.some((name) => name.startsWith("audio/"))) return false;
        // review: do we need this somewhat expensive further check? I don't think Bloom publishes audio that isn't used.
        const htmlFileName = htmlFileToRead(topLevel(entries.names));
        return hasAudioSentences((htmlFileName && (await entries.text(htmlFileName))) ?? "");
    }

    /**
     * Deletes each item's file and each book's thumbnail. It first closes the open book, if one is open, which may
     * be one of the deleted books. No book shows while the user deletes one, so nothing is lost when it was another.
     */
    function deleteBooksAndShelves(items: StoredBookOrShelf[]): Promise<void> {
        return oneAtATime(async () => {
            await closeNow();
            items.forEach((item) => {
                d.remove(item.filepath);
                if (!isShelf(item) && item.thumbPath) d.remove(item.thumbPath);
            });
        });
    }

    async function saveThumbnail(entries: BookEntries, bookFilePath: string): Promise<string | undefined> {
        const thumbFilename = THUMBNAILS.find((name) => entries.names.includes(name));
        if (!thumbFilename) return undefined;
        d.ensureFolder(d.thumbsFolder);
        const thumbExtension = thumbFilename.slice(thumbFilename.lastIndexOf("."));
        const outPath = `${d.thumbsFolder}/${thumbnailName(bookFilePath)}${thumbExtension}`;
        await entries.save(thumbFilename, outPath);
        return outPath;
    }

    return {
        importBookFile,
        checkBookFile,
        bookInstanceIdOf,
        checkShelfFile,
        importShelfFile,
        openBookForReading,
        closeOpenBook,
        deleteBooksAndShelves,
    };
}

export type BookStorage = ReturnType<typeof createBookStorage>;

/**
 * The files that may be a book's thumbnail, the first choice first, as in the existing Bloom Reader. The thumbnails are
 * served from the origin of the app's own pages, so a page or an SVG that a book brought as one could run scripts there.
 */
const THUMBNAILS = ["thumbnail.png", "thumbnail.jpg"];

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
