/**
 * The origin of a URL, such as `bloomreader://app`, or undefined when it cannot be parsed. `URL.origin` is "null" for a
 * scheme of the app's own, although WebKit gives such a page its origin.
 */
export function originOf(url: string): string | undefined {
    try {
        const { protocol, host } = new URL(url);
        return `${protocol}//${host}`;
    } catch {
        return undefined;
    }
}
