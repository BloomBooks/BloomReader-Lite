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

export function isBookFile(filePath: string): boolean {
    const lower = filePath.toLowerCase();
    return lower.endsWith(".bloomd") || lower.endsWith(".bloompub");
}

export function isShelfFile(filePath: string): boolean {
    return filePath.toLowerCase().endsWith(".bloomshelf");
}
