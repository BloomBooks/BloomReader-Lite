/**
 * Which messages the app accepts from the page that posted one.
 * - "full": the app's own pages (the book list and Bloom Player), which may send every message.
 * - "library": Bloom Library, which may send only LIBRARY_MESSAGES.
 * - "none": anything else, whose messages the app drops.
 */
export type BridgeAccess = "full" | "library" | "none";

/** The messages that Bloom Library sends when it is shown in the app. */
export const LIBRARY_MESSAGES: ReadonlySet<string> = new Set(["go_home"]);

/**
 * Works out the access of the frame that posted a message, from the `nativeEvent.url` that react-native-webview gives
 * with it. This is an allow-list: whatever it does not recognize, including an empty or missing url, gets "none".
 *
 * What `url` holds differs by platform (react-native-webview 14.0.1; read again at each upgrade of it):
 * - Android gives the origin of the posting frame, with no path. For every `file://` page that origin is the string
 *   "file://", so on Android the app cannot tell its own pages from a book's files, only from remote pages.
 *   A sandboxed iframe or a `data:` page reports "null", which must not pass.
 * - iOS gives the full URL of the posting frame, so the app's own pages are recognized by the folder they are in.
 *
 * @param webRootFolder The `file://` URL of the folder that holds the book list and Bloom Player.
 */
export function bridgeAccess(
    url: string | null | undefined,
    platform: string,
    webRootFolder: string
): BridgeAccess {
    if (!url) return "none";
    if (platform === "android" && url === "file://") return "full";
    if (platform === "ios" && isUnderFolder(url, webRootFolder)) return "full";
    return isBloomLibrary(url) ? "library" : "none";
}

/** Whether the app handles a message of this type from a page with this access. */
export function mayHandle(access: BridgeAccess, messageType: unknown): boolean {
    if (access === "full") return true;
    if (access === "library") {
        return typeof messageType === "string" && LIBRARY_MESSAGES.has(messageType);
    }
    return false;
}

function isUnderFolder(url: string, folder: string): boolean {
    const parsedUrl = parse(url);
    const parsedFolder = parse(folder.endsWith("/") ? folder : folder + "/");
    if (!parsedUrl || !parsedFolder) return false;
    if (parsedUrl.protocol !== "file:" || parsedFolder.protocol !== "file:") {
        return false;
    }
    // Parsing has removed "." and ".." segments, so a path that climbs out of the folder no longer starts with it.
    return (
        parsedUrl.host === parsedFolder.host &&
        parsedUrl.pathname.startsWith(parsedFolder.pathname)
    );
}

function isBloomLibrary(url: string): boolean {
    const parsed = parse(url);
    if (!parsed || parsed.protocol !== "https:" || parsed.port) return false;
    return (
        parsed.hostname === "bloomlibrary.org" ||
        parsed.hostname.endsWith(".bloomlibrary.org")
    );
}

function parse(url: string): URL | undefined {
    try {
        return new URL(url);
    } catch {
        return undefined;
    }
}
