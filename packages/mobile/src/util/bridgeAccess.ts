import { BLOOM_PLAYER_PAGE } from "bloom-reader-shared/toBackend/bloomPlayerMessages";
import { originOf } from "./originOf";

/**
 * Which messages the app accepts from the page that posted one.
 * - "full": the book list, which may send every message.
 * - "library": Bloom Library, which may call only LIBRARY_METHODS.
 * - "none": anything else, whose messages the app drops. Bloom Player posts nothing to the app: it shows in a frame
 *   over the book list, and posts to the book list (see ReaderFrame in packages/web).
 */
export type BridgeAccess = "full" | "library" | "none";

/**
 * The bridge methods that Bloom Library calls when it is shown in the app. Its `go_home` message becomes a call to
 * showBookList, and its `close_keyboard` one to closeKeyboard, in the script of Bloom Library's WebView
 * (libraryScript in WebviewUtil.ts).
 */
const LIBRARY_METHODS: ReadonlySet<string> = new Set(["showBookList", "closeKeyboard"]);

/** The book list's page in the web root folder. */
const BOOK_LIST_PAGE = "index.html";

/**
 * Works out the access of the frame that posted a message. This is an allow-list: whatever it does not recognize,
 * including an empty or missing url, gets "none". receiveMessage then allows only "full" from the app's WebView and
 * only "library" from Bloom Library's.
 *
 * Full access needs the token that only the bridge script in the app's own pages holds (see bridgeToken.ts), and a
 * sender URL that fits those pages. `url` is the `nativeEvent.url` that react-native-webview gives with the message,
 * and it differs by platform (react-native-webview 14.0.1; read again at each upgrade of it):
 * - Android, on a current system WebView, gives the origin of the posting frame. For the app's pages it is the app
 *   origin (modules/app-origin), which Chromium fills in and no page can change. A book's frames have an origin of
 *   their own, so their messages get "none". On an old WebView without WEB_MESSAGE_LISTENER it gives the URL of the
 *   top page instead, whichever frame posted.
 * - iOS gives the full URL of the posting frame (checked on iOS 26).
 * Where there is a full URL, it must be in the folder that holds the app's pages.
 *
 * Because an origin cannot tell one of the app's pages from another, the app's own pages get full access only while
 * the top page is the book list (`index.html` in the web root folder), and only when a full sender URL is that page
 * too. A book's script could send the WebView to another of the app's pages, where the bridge script would give it the
 * token; such a page gets "none".
 *
 * @param hasBridgeToken Whether the message came with the app's token.
 * @param webRootFolder The URL, on the app origin, of the folder that holds the book list and Bloom Player.
 * @param topPageUrl The URL of the page that the WebView shows, as its last navigation gave it.
 */
export function bridgeAccess(
    url: string | null | undefined,
    hasBridgeToken: boolean,
    webRootFolder: string,
    topPageUrl: string
): BridgeAccess {
    if (!url) return "none";
    // What a current Android WebView gives for every one of the app's pages (see above).
    const isPagesOrigin = url === originOf(webRootFolder);
    const senderPath = isPagesOrigin ? undefined : pathInFolder(url, webRootFolder);
    if (hasBridgeToken && (isPagesOrigin || senderPath !== undefined)) {
        const onBookList =
            pathInFolder(topPageUrl, webRootFolder) === BOOK_LIST_PAGE &&
            (isPagesOrigin || senderPath === BOOK_LIST_PAGE);
        return onBookList ? "full" : "none";
    }
    return isBloomLibrary(url) ? "library" : "none";
}

/**
 * The top page after the app's WebView reports a navigation to `url`. An old Android System WebView reports the
 * navigations of frames too, so while a book is open, Bloom Player's page loading in its frame leaves the top page
 * as it was; otherwise the book list would lose its access to the bridge. So while a book is open, a book's script that
 * sends the top page to Bloom Player's page keeps full access, which it has through the same-origin frame anyway.
 */
export function topPageAfterNavigation(
    topPageUrl: string,
    url: string,
    webRootFolder: string,
    readerOpen: boolean
): string {
    return readerOpen && pathInFolder(url, webRootFolder) === BLOOM_PLAYER_PAGE ? topPageUrl : url;
}

/** Whether the app handles a bridge message for this method from a page with this access. */
export function mayHandle(access: BridgeAccess, method: unknown): boolean {
    if (access === "full") return true;
    if (typeof method !== "string") return false;
    if (access === "library") return LIBRARY_METHODS.has(method);
    return false;
}

/**
 * The path of a URL inside the folder, such as "index.html" or "bloom-player/bloomplayer.htm", or undefined when the
 * URL is not in that folder. Parsing removes "." and ".." segments, so a path that climbs out of the folder is not in it.
 */
function pathInFolder(url: string, folder: string): string | undefined {
    const parsedUrl = parse(url);
    const parsedFolder = parse(folder.endsWith("/") ? folder : folder + "/");
    if (
        !parsedUrl ||
        !parsedFolder ||
        parsedUrl.protocol !== parsedFolder.protocol ||
        parsedUrl.host !== parsedFolder.host ||
        !parsedUrl.pathname.startsWith(parsedFolder.pathname)
    ) {
        return undefined;
    }
    return parsedUrl.pathname.slice(parsedFolder.pathname.length);
}

/** Whether a URL is a page of Bloom Library. */
export function isBloomLibrary(url: string): boolean {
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
