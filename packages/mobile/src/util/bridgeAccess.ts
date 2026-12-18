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
 * Works out the access of the frame that posted a message. This is an allow-list: whatever it does not recognize,
 * including an empty or missing url, gets "none".
 *
 * Full access needs both the token that only the app's own pages hold (see bridgeToken.ts) and a sender URL that
 * fits those pages. `url` is the `nativeEvent.url` that react-native-webview gives with the message, and it differs
 * by platform (react-native-webview 14.0.1; read again at each upgrade of it):
 * - Android, on a current system WebView, gives the origin of the posting frame. For the app's `file://` pages that
 *   is the string "null" (checked on Android 11, 14 and 16), the same as for a sandboxed iframe or a `data:` page,
 *   so there only the token tells them apart. On an old WebView without WEB_MESSAGE_LISTENER it gives the URL of
 *   the top page instead, whichever frame posted.
 * - iOS gives the full URL of the posting frame.
 * Where there is a full URL, it must be in the folder that holds the app's pages.
 *
 * @param hasBridgeToken Whether the message came with the app's token.
 * @param webRootFolder The `file://` URL of the folder that holds the book list and Bloom Player.
 */
export function bridgeAccess(
    url: string | null | undefined,
    hasBridgeToken: boolean,
    platform: string,
    webRootFolder: string
): BridgeAccess {
    if (!url) return "none";
    if (hasBridgeToken) {
        if (platform === "android" && url === "null") return "full";
        if (
            (platform === "android" || platform === "ios") &&
            isUnderFolder(url, webRootFolder)
        ) {
            return "full";
        }
    }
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
