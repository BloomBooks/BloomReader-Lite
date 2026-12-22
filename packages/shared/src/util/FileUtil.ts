export function nameFromPath(path: string): string {
    return path.slice(path.lastIndexOf("/") + 1);
}

/** The text with its percent-escapes decoded, or as it is when a "%" in it does not start an escape. */
export function decodeIfEncoded(text: string): string {
    try {
        return decodeURIComponent(text);
    } catch {
        return text;
    }
}

/**
 * The name of the file at a path or URL, decoded. A content:// URI holds the file's whole path as one encoded segment,
 * such as `1DE5-2C02%3ABloomExternal%2FMoon.bloompub`.
 */
export function decodedFileName(path: string): string {
    return nameFromPath(decodeIfEncoded(path));
}

export function isBookFile(filePath: string): boolean {
    const lower = filePath.toLowerCase();
    return lower.endsWith(".bloomd") || lower.endsWith(".bloompub");
}

export function isShelfFile(filePath: string): boolean {
    return filePath.toLowerCase().endsWith(".bloomshelf");
}
