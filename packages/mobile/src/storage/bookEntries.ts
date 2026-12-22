import { decodeIfEncoded, nameFromPath } from "bloom-reader-shared/util/FileUtil";
import { Directory, File } from "expo-file-system";
import { unzip, unzipAssets } from "react-native-zip-archive";
import { Locations } from "../constants/Locations";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import { listFileNames, safeUnlink } from "../util/FileUtil";
import { Path } from "../util/Path";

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

/** Whether a path is a content:// URI, such as a book on an SD card that the Storage Access Framework gives. */
const isContentUri = (path: string) => path.startsWith("content://");

/**
 * Unzips a book file into a folder, and gives the folder's path. react-native-zip-archive takes a path, not a URL, so
 * the percent-escapes in a file:// URL are decoded. A content:// file, such as a book on an SD card that the Storage
 * Access Framework lets the app read, is read through Android's content resolver, which `unzipAssets` uses for such a
 * URI.
 */
export function unzipBook(bookFilePath: string, folder: string): Promise<string> {
    return isContentUri(bookFilePath)
        ? unzipAssets(bookFilePath, folder)
        : unzip(decodeIfEncoded(bookFilePath), folder);
}

/**
 * Calls `read` with the files in a book. On Android they are read from the book's zip, and nothing is unpacked. Where
 * the app has no code to read a zip in place, which is on iOS and for a content:// file, the book is unzipped once,
 * into `unzipFolder`, which no other book may use at the same time, and the folder is deleted afterwards.
 */
export async function readBookEntries<T>(
    bookFilePath: string,
    read: (book: BookEntries) => Promise<T>,
    unzipFolder = tempFolderFor(bookFilePath)
): Promise<T> {
    const native = bloomReaderAndroid;
    if (native && !isContentUri(bookFilePath)) {
        return read({
            names: await native.zipEntryNames(bookFilePath),
            text: async (name) => (await native.zipEntryText(bookFilePath, name)) ?? undefined,
            save: (name, toPath) => native.saveZipEntry(bookFilePath, name, toPath),
            check: () => native.checkZip(bookFilePath),
        });
    }
    safeUnlink(unzipFolder);
    try {
        return await read(entriesInFolder("file://" + (await unzipBook(bookFilePath, unzipFolder))));
    } finally {
        // Also when the book cannot be unzipped, which leaves the files before the one that failed.
        safeUnlink(unzipFolder);
    }
}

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

let tempFolderCount = 0;

// A folder in the cache named for the book's file. A name with a percent sign, as every content:// URI has, is
// replaced by a number.
function tempFolderFor(bookFilePath: string): string {
    const name = nameFromPath(bookFilePath);
    return Path.join(Locations.CacheFolder, `${name.includes("%") ? `book-${++tempFolderCount}` : name}_FILES/`);
}
