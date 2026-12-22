import { isShelfFile, nameFromPath } from "../util/FileUtil";

/**
 * The name, without its extension, of the file that a Bloom Library download URL gives, as the existing Bloom Reader
 * finds it: the URL's path is decoded, and the name is the part after its last "/", up to its last ".". A "+" stays,
 * as Android's `Uri.getPath` leaves it. Gives "" when the URL has no such name or its path cannot be decoded.
 */
export function downloadFileName(url: string): string {
    let path: string;
    try {
        path = decodeURIComponent(new URL(url).pathname);
    } catch {
        return "";
    }
    const name = nameFromPath(path);
    const dot = name.lastIndexOf(".");
    return dot < 0 ? name : name.slice(0, dot);
}

/**
 * The title that the download progress bar shows for a file name from downloadFileName, as the existing Bloom Reader's
 * titleFromName makes it. Names from Bloom Library have "+" for each space. A run of "+" may stand for a real "+" or
 * for several characters that were each replaced, so every "+" becomes a space and a run of spaces becomes one.
 */
export function titleFromFileName(name: string): string {
    return name.replace(/\+/g, " ").replace(/ {2,}/g, " ");
}

/** Whether a Bloom Library download URL gives a shelf: whether the last segment of its path ends in `.bloomshelf`. */
export function isShelfDownload(url: string): boolean {
    try {
        return isShelfFile(new URL(url).pathname);
    } catch {
        return false;
    }
}
