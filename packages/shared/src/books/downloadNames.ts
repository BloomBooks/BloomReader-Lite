import { decodeIfEncoded, nameFromPath } from "../util/FileUtil";

/**
 * The name, without its extension, of the file that a Bloom Library download URL gives: the last segment of the URL's
 * path, up to its last ".". It stays encoded as it is in the URL, so that it can go into a `file://` URL as it is.
 * Gives "" when the URL has no such name.
 */
export function downloadFileName(url: string): string {
    let path: string;
    try {
        path = new URL(url).pathname;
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
    return decodeIfEncoded(name).replace(/\+/g, " ").replace(/ {2,}/g, " ");
}

/** Whether a Bloom Library download URL gives a shelf: whether the last segment of its path ends in `.bloomshelf`. */
export function isShelfDownload(url: string): boolean {
    try {
        return nameFromPath(new URL(url).pathname).toLowerCase().endsWith(".bloomshelf");
    } catch {
        return false;
    }
}
