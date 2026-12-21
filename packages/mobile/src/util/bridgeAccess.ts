/**
 * Which messages the app accepts from the page that posted one.
 * - "full": the book list, which may send every message.
 * - "player": Bloom Player, and any other of the app's `file://` pages that is not the book list, which may send Bloom
 *   Player's own messages (such as backButtonClicked) and PLAYER_METHODS. A book's own script runs alongside Bloom
 *   Player and can post whatever Bloom Player can, so this is all it gets.
 * - "library": Bloom Library, which may call only LIBRARY_METHODS.
 * - "none": anything else, whose messages the app drops.
 */
export type BridgeAccess = "full" | "player" | "library" | "none";

/**
 * The bridge methods that Bloom Library calls when it is shown in the app. Its `go_home` message becomes a call to
 * showBookList in the bridge script (WebviewUtil.ts).
 */
const LIBRARY_METHODS: ReadonlySet<string> = new Set(["showBookList"]);

/**
 * The bridge methods and events that the app accepts while it shows Bloom Player: the bridge script's consoleLog
 * (WebviewUtil.ts), and showBookList.
 */
const PLAYER_METHODS: ReadonlySet<string> = new Set([
    "consoleLog",
    "showBookList",
]);

/**
 * Works out the access of the frame that posted a message. This is an allow-list: whatever it does not recognize,
 * including an empty or missing url, gets "none".
 *
 * Full access needs the token that only the bridge script in the app's `file://` pages holds (see bridgeToken.ts),
 * and a sender URL that fits those pages. `url` is the `nativeEvent.url` that react-native-webview gives with the
 * message, and it differs by platform (react-native-webview 14.0.1; read again at each upgrade of it):
 * - Android, on a current system WebView, gives the origin of the posting frame. For the app's `file://` pages that
 *   is the string "null" (checked on Android 11, 14 and 16), the same as for a sandboxed iframe or a `data:` page,
 *   so there only the token tells them apart. On an old WebView without WEB_MESSAGE_LISTENER it gives the URL of
 *   the top page instead, whichever frame posted.
 * - iOS gives the full URL of the posting frame (checked on iOS 26).
 * Where there is a full URL, it must be in the folder that holds the app's pages.
 *
 * Because Android cannot tell the book list from Bloom Player by the sender URL, the app's own pages get full access
 * only while the top page is the book list (`index.html` in the web root folder), and only when a full sender URL is
 * that page too. Otherwise they get "player" access: on Bloom Player's page, and on any other `file://` page that a
 * book's script could send the WebView to.
 *
 * @param hasBridgeToken Whether the message came with the app's token.
 * @param webRootFolder The `file://` URL of the folder that holds the book list and Bloom Player.
 * @param topPageUrl The URL of the page that the WebView shows, as its last navigation gave it.
 */
export function bridgeAccess(
    url: string | null | undefined,
    hasBridgeToken: boolean,
    webRootFolder: string,
    topPageUrl: string
): BridgeAccess {
    if (!url) return "none";
    if (
        hasBridgeToken &&
        (url === "null" || isUnderFolder(url, webRootFolder))
    ) {
        return isBookList(topPageUrl, webRootFolder) &&
            (url === "null" || isBookList(url, webRootFolder))
            ? "full"
            : "player";
    }
    return isBloomLibrary(url) ? "library" : "none";
}

/** Whether the app handles a bridge message for this method from a page with this access. */
export function mayHandle(access: BridgeAccess, method: unknown): boolean {
    if (access === "full") return true;
    if (typeof method !== "string") return false;
    if (access === "player") return PLAYER_METHODS.has(method);
    if (access === "library") return LIBRARY_METHODS.has(method);
    return false;
}

/** Whether the app accepts Bloom Player's own messages (which are not bridge messages) from a page with this access. */
export function mayHandleBloomPlayerMessage(access: BridgeAccess): boolean {
    return access === "full" || access === "player";
}

/** Whether the URL is the book list's page, `index.html` in the web root folder, whatever its query. */
function isBookList(url: string, webRootFolder: string): boolean {
    const parsedUrl = parse(url);
    const parsedFolder = parse(withSlash(webRootFolder));
    return (
        !!parsedUrl &&
        !!parsedFolder &&
        parsedUrl.protocol === "file:" &&
        parsedFolder.protocol === "file:" &&
        parsedUrl.host === parsedFolder.host &&
        parsedUrl.pathname === parsedFolder.pathname + "index.html"
    );
}

function withSlash(folder: string): string {
    return folder.endsWith("/") ? folder : folder + "/";
}

function isUnderFolder(url: string, folder: string): boolean {
    const parsedUrl = parse(url);
    const parsedFolder = parse(withSlash(folder));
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
