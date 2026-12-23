import type { BookEntries } from "bloom-reader-shared/backend/bookStorage";
import { Directory, File } from "expo-file-system";
import { unzipAssets } from "react-native-zip-archive";
import { listFileNames, newCacheFolder, safeUnlink } from "../util/FileUtil";
import { bookZip } from "./bookZip";

/**
 * Whether a path is a content:// URI, such as a book on an SD card that the Storage Access Framework gives. Android reads
 * such a file only from its start to its end, so the book is unzipped whole, as in the existing Bloom Reader
 * (ZipFileOrUri). No other book is.
 */
const isContentUri = (path: string) => path.startsWith("content://");

/** Unzips a content:// book into a folder, and gives its files. */
async function unzip(contentUri: string, folder: string): Promise<BookEntries> {
    await unzipAssets(contentUri, folder);
    return entriesInFolder(folder);
}

/** Calls `read` with the files in a book. */
export async function readBookEntries<T>(bookFilePath: string, read: (book: BookEntries) => Promise<T>): Promise<T> {
    if (!isContentUri(bookFilePath)) {
        return read({
            names: await bookZip.zipEntryNames(bookFilePath),
            text: async (name) => (await bookZip.zipEntryText(bookFilePath, name)) ?? undefined,
            save: (name, toPath) => bookZip.saveZipEntry(bookFilePath, name, toPath),
            check: () => bookZip.checkZip(bookFilePath),
        });
    }
    const folder = newCacheFolder("unzipped");
    try {
        return await read(await unzip(bookFilePath, folder));
    } finally {
        // Also when the book cannot be unzipped, which leaves the files before the one that failed.
        safeUnlink(folder);
    }
}

/** Opens a book for the book's origin to serve from a folder, and gives the names of its files (see BookStorageDevice). */
export async function openBook(bookFilePath: string, folder: string): Promise<string[]> {
    if (isContentUri(bookFilePath)) return (await unzip(bookFilePath, folder)).names;
    return bookZip.openBook(bookFilePath, folder);
}

export const closeBook = () => bookZip.closeBook();

function entriesInFolder(folder: string): BookEntries {
    const audioFolder = `${folder}/audio`;
    const audioNames = new Directory(audioFolder).exists ? listFileNames(audioFolder) : [];
    // The names are not URL-encoded, and a File takes a URL.
    const fileNamed = (name: string) => new File(folder, name.split("/").map(encodeURIComponent).join("/"));
    return {
        names: [...listFileNames(folder), ...audioNames.map((name) => `audio/${name}`)],
        text: async (name) => {
            const file = fileNamed(name);
            return file.exists ? file.text() : undefined;
        },
        save: async (name, toPath) => {
            await fileNamed(name).move(new File(toPath), { overwrite: true });
        },
        // Unzipping the book read every file.
        check: async () => {},
    };
}
