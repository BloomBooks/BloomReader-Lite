import { Asset } from "expo-asset";
import { Directory, File, Paths } from "expo-file-system";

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

export function isBookFile(filePath: string): boolean {
    const toLower = filePath.toLowerCase();
    return toLower.endsWith(".bloomd") || toLower.endsWith(".bloompub");
}

export function isShelfFile(filePath: string): boolean {
    return filePath.toLowerCase().endsWith(".bloomshelf");
}

// Turns a filepath into something that can be used as a filename
export function nameifyPath(filepath: string): string {
    // REVIEW: Hmm... would calling encodeURIComponent work instead? [JS]
    return filepath.replace(/[/:]/g, "--");
}

export function extension(filepath: string): string {
    return filepath.slice(filepath.lastIndexOf(".") + 1).toLocaleLowerCase();
}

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

export function ensureFolder(folderPath: string): void {
    new Directory(folderPath).create({
        intermediates: true,
        idempotent: true,
    });
}

/**
 * Returns the names, not URL-encoded, of the files and folders directly inside a folder
 */
export function listFileNames(folderPath: string): string[] {
    return new Directory(folderPath).list().map((entry) => entry.name);
}

/**
 * Finds the first HTM file in the book
 */
export function findHtmFile(bookFolderPath: string): string {
    const directoryContents = listFileNames(`file://${bookFolderPath}`);
    const htmFiles = directoryContents.filter((filename) =>
        filename.endsWith(".htm")
    );
    if (htmFiles.length === 0) {
        throw new Error("Couldn't find any HTM files in book");
    }
    const htmFilename = htmFiles[0];
    return htmFilename;
}
