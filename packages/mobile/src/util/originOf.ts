/** The URL in parts, or undefined when it cannot be parsed. */
export function parseUrl(url: string): URL | undefined {
    try {
        return new URL(url);
    } catch {
        return undefined;
    }
}

/**
 * The origin of a URL, such as `bloomreader://app`, or undefined when it cannot be parsed. `URL.origin` is "null" for a
 * scheme of the app's own, although WebKit gives such a page its origin.
 */
export function originOf(url: string): string | undefined {
    const parsed = parseUrl(url);
    return parsed && `${parsed.protocol}//${parsed.host}`;
}
