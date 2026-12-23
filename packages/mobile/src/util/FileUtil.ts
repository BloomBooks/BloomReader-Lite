import { htmlFileOfBook } from "bloom-reader-shared/books/htmlFile";
import { Asset } from "expo-asset";
import { Directory, File, Paths } from "expo-file-system";
import { Locations } from "../constants/Locations";
import { Path } from "bloom-reader-shared/util/Path";

/** The folders in the cache that hold the temporary folders of imports, WiFi transfers and books that are unzipped to be read. */
const TEMPORARY_FOLDERS = ["import", "wifi", "unzipped"] as const;

const cacheFolderCounts: Record<string, number> = {};

/** A new, empty folder under `parent` in the cache, numbered so that each call gives a different one while the app runs. */
export function newCacheFolder(parent: (typeof TEMPORARY_FOLDERS)[number]): string {
    cacheFolderCounts[parent] = (cacheFolderCounts[parent] || 0) + 1;
    const folder = Path.join(Locations.CacheFolder, parent, String(cacheFolderCounts[parent]));
    safeUnlink(folder);
    ensureFolder(folder);
    return folder;
}

/**
 * Deletes the folders that newCacheFolder made in an earlier run and that stayed because the app stopped, such as in
 * the middle of a large bundle. Those of this run stay, because Android may start the app's screen again while an import
 * runs on.
 */
export function removeLeftoverCacheFolders(): void {
    for (const parent of TEMPORARY_FOLDERS) {
        if (!cacheFolderCounts[parent]) safeUnlink(Path.join(Locations.CacheFolder, parent));
    }
}

/**
 * Deletes a directory or file
 * @remarks Based on rnfsSafeUnlink in BloomReader-RN
 */
export function safeUnlink(path: string): void {
    try {
        const { exists, isDirectory } = Paths.info(path);
        if (!exists) return;
        if (isDirectory) new Directory(path).delete();
        else new File(path).delete();

        if (Paths.info(path).exists) {
            throw new Error(`Tried to delete ${path}, but it's still there!`);
        }
    } catch (err) {
        console.error({
            logMessage: `[safeUnlink] Error deleting file: ${path}\n${JSON.stringify(
                err
            )}`,
        });
    }
}

export { isBookFile, isShelfFile } from "bloom-reader-shared/util/FileUtil";

export async function copyAssetAsync(options: { asset: Asset; to: string }) {
    const { asset, to } = options;

    if (encodeURI(asset.name) !== asset.name) {
        // Surprisingly, expo-asset doesn't seem to encode special characters in the asset name
        // when generating the asset's URI.
        // Notably, asset names with space on iOS will break :( :( :(
        //
        // The URI will look something like: http://192.168.1.42:8081/assets/assets/books/${asset.name}.{asset.type}?[some expo-generated params]
        // asset.name should theoretically be encoded according to encodeURI, but I saw it in unencoded form.
        // Although in JS-land we can try to manually fix asset.uri (surprisingly), that still doesn't fix the end result
        // because it just downloads an "Asset not found" result.
        // I'd guess that's because the encoded URI is not properly decoded by Expo,
        // which would be unsurprising since it fails to encode it.
        // So, seems like there's nothing I can think of to fix this,
        // other than to not include assets that have spaces in their filename.
        console.warn(
            `Asset name contains special characters. Downloading the asset may not work.\nDecoded: ${
                asset.name
            }\nEncoded: ${encodeURI(asset.name)}`
        );
    }
    if (asset.localUri && !asset.localUri.includes(":")) {
        // When expo-updates is not serving the assets, expo-asset treats an Android image as already downloaded and
        // gives the name of its drawable resource. File needs a URI, so make downloadAsync copy the image to a file.
        asset.downloaded = false;
    }
    await asset.downloadAsync();

    if (!asset.localUri) {
        throw new Error("Asset localUri expected, but was null or empty.");
    }

    await new File(asset.localUri).copy(new File(to), { overwrite: true });
}

/** When a file last changed, in milliseconds since 1970, 0 when the device cannot tell, or undefined when there is none. */
export function modifiedAt(path: string): number | undefined {
    const info = new File(path).info();
    return info.exists ? (info.modificationTime ?? 0) : undefined;
}

/** Whether a file or folder is at the path. */
export function pathExists(path: string): boolean {
    return Paths.info(path).exists;
}

/** Deletes everything in a folder but the file or folder named `keep`. */
export function emptyFolderExcept(folderPath: string, keep: string): void {
    const folder = new Directory(folderPath);
    if (!folder.exists) return;
    for (const entry of folder.list()) {
        if (entry.name !== keep) safeUnlink(entry.uri);
    }
}

export function ensureFolder(folderPath: string): void {
    new Directory(folderPath).create({
        intermediates: true,
        idempotent: true,
    });
}

/**
 * Returns the names, not URL-encoded, of the files directly inside a folder, without its folders, so that a folder
 * whose name ends in ".htm" is never taken for a book's HTML file.
 */
export function listFileNames(folderPath: string): string[] {
    return new Directory(folderPath)
        .list()
        .filter((entry) => entry instanceof File)
        .map((entry) => entry.name);
}

/** Returns the names, not URL-encoded, of the files and folders directly inside a folder. */
export function listEntryNames(folderPath: string): string[] {
    return new Directory(folderPath).list().map((entry) => entry.name);
}

/**
 * Finds the first HTM file in the book
 */
export function findHtmFile(bookFolderPath: string): string {
    const htmFilename = htmlFileOfBook(
        listFileNames(`file://${bookFolderPath}`)
    );
    if (!htmFilename) {
        throw new Error("Couldn't find any HTM files in book");
    }
    return htmFilename;
}
