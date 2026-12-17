import {
    Book,
    BookFeatures,
    BookOrShelf,
    isShelf,
    Shelf,
} from "@shared/models/BookOrShelf";
import { nameFromPath } from "@shared/util/FileUtil";
import { Directory, File } from "expo-file-system";
import { Platform } from "react-native";
import { unzip } from "react-native-zip-archive";
import { Locations } from "../constants/Locations";
import { castUnknownErrorToString, logError } from "../util/ErrorLog";
import {
    ensureFolder,
    extension,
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

interface ShelfFileContents {
    id: string;
    label: Array<{ [localeName: string]: string }>;
    color: string;
    tags: string[];
}

interface MetaData {
    bloomdVersion?: number;
    features?: BookFeatures[];
}

export function createDirectories(): void {
    ensureFolder(PRIVATE_BOOKS_DIR);
    ensureFolder(THUMBS_DIR);
}

// Caches thumbnail and extracts metadata for BookCollection
export async function importBookFile(filepath: string): Promise<Book> {
    const tmpBookPath = await extractBookToTmp(filepath);
    const thumbPath = await saveThumbnail(tmpBookPath, filepath);
    const metaData = JSON.parse(
        await new File(tmpBookPath, "meta.json").text()
    );
    const bookFeatures = await getFeaturesList(metaData, tmpBookPath);
    const fileInfo = new File(filepath).info();
    if (!fileInfo.exists) {
        throw new Error("File does not exist: " + filepath);
    }
    const modifiedAt = fileInfo.modificationTime ?? 0;
    safeUnlink(tmpBookPath);
    const book = {
        filepath,
        title: metaData.title,
        allTitles: JSON.parse(metaData.allTitles.replace(/\n/g, " ")), // Remove newlines to avoid JSON parse error
        tags: metaData.tags,
        features: bookFeatures,
        thumbPath,
        modifiedAt,
        brandingProjectName: metaData.brandingProjectName,
        bloomdVersion: metaData.bloomdVersion ? metaData.bloomdVersion : 0,
    };
    return book;
}

// Parses shelf file and return Shelf based on contents
export async function importShelfFile(filepath: string): Promise<Shelf> {
    const fileContents = JSON.parse(
        await new File(filepath).text()
    ) as ShelfFileContents;
    const fileInfo = new File(filepath).info();
    if (!fileInfo.exists) {
        throw new Error("filepath does not exist: " + filepath);
    }
    const modifiedAt = fileInfo.modificationTime ?? 0;
    return { ...fileContents, filepath, modifiedAt };
}

export function privateStorageDirs() {
    return [PRIVATE_BOOKS_DIR];
}

async function storageDirs() {
    const dirs = privateStorageDirs();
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
 * Based off BloomReader-RN's corresponding version
 * @returns A promise of an array of strings. The strings represent the filepaths.
 */
export async function getPublicDirFiles(): Promise<string[]> {
    const dirPaths = (await storageDirs()).filter(
        (path) => path !== PRIVATE_BOOKS_DIR
    );
    let files: string[] = [];
    for (let i = 0; i < dirPaths.length; ++i) {
        if (new Directory(dirPaths[i]).exists)
            files = files.concat(listFileNames(dirPaths[i]));
    }
    return files;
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

export async function safeOpenBookForReading(bookFilePath: string) {
    if (bookFilePath.includes("%")) {
        const from = bookFilePath;

        // react-native-zip-archive throws an error if bookFilePath is a valid percent-encoded URL.
        // It would be understandable to throw an error on invalid URL's that contain percent chucked into random places,
        // but these appear to be a valid URL, and Expo FileSystem doesn't crash on them
        //
        // To work around this, rename them to something without percent signs before passing them to react-native-zip-archive
        bookFilePath = Path.join(Locations.CacheFolder, "temp.bloompub");

        await new File(from).copy(new File(bookFilePath), {
            overwrite: true,
        });
    }

    return openBookForReading(bookFilePath);
}

export async function getThumbnail(
    thumbPath: string | undefined
): Promise<{ data: string; format: string } | undefined> {
    if (!thumbPath) return undefined;

    return {
        data: await new File(thumbPath).base64(),
        format: extension(thumbPath),
    };
}

/**
 * Corresponds to BloomReader-RN's util/getFeaturesList.ts::getFeaturesList()
 * @remarks Moved to BookStorage to avoid require cycle from BookStorage.ts -> getFeaturesList.ts -> BookStorage.ts
 */
async function getFeaturesList(
    metaData: MetaData,
    tmpBookPath: string
): Promise<BookFeatures[]> {
    if (
        metaData.features &&
        metaData.bloomdVersion &&
        metaData.bloomdVersion >= 1
    )
        return metaData.features;

    const features = [];
    if (await hasAudio(tmpBookPath)) features.push(BookFeatures.talkingBook);
    // Note: in this case, more features may be added after BloomPlayer parses the HTML

    return features;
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
    const hasAudioSentences = html.includes("audio-sentence");
    return hasAudioFiles && hasAudioSentences;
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
    const fileList = listFileNames(bookDir);
    const htmlFileName = fileList.find((entryName) =>
        /\.html?$/.test(entryName)
    );

    if (!htmlFileName) {
        return "";
    }
    const htmPath = Path.join(bookDir, encodeURIComponent(htmlFileName));
    return new File(htmPath).text();
}

//   export function deleteBooksAndShelves(items: BookOrShelf[]) {
//     items.forEach(item => {
//       rnfsSafeUnlink(item.filepath);
//       if (!isShelf(item) && item.thumbPath) rnfsSafeUnlink(item.thumbPath);
//     });
//   }

export function deleteBooksAndShelves(items: BookOrShelf[]) {
    items.forEach((item) => {
        safeUnlink(item.filepath);
        if (!isShelf(item) && item.thumbPath) safeUnlink(item.thumbPath);
    });
}

//   export function openBookFolderPath(): string {
//     return OPEN_BOOK_DIR;
//   }

async function extractBookToTmp(inPath: string): Promise<string> {
    let filename = nameFromPath(inPath);
    if (filename.includes("%")) {
        // react-native-zip-archive throws an error if bookFilePath is a valid percent-encoded URL.
        // It would be understandable to throw an error on invalid URL's that contain percent chucked into random places,
        // but these appear to be a valid URL, and Expo FileSystem doesn't crash on them
        //
        // To work around this, rename them to something without percent signs before passing them to react-native-zip-archive
        filename = "TEMP_BOOK";
        const intermediatePath = Path.join(
            Locations.CacheFolder,
            "temp.bloompub"
        );

        await new File(inPath).copy(new File(intermediatePath), {
            overwrite: true,
        });

        inPath = intermediatePath;
    }

    const outPath = Path.join(Locations.CacheFolder, `${filename}_FILES/`);
    safeUnlink(outPath);
    return "file://" + (await unzip(inPath, outPath));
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
