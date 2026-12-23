import { Listeners, Transport } from "./transport";

/**
 * The two halves of the transport between the frontend in a React Native WebView and the native host.
 *
 * Page to native: in the app's own pages (IS_APP_PAGE), the host's bridge script puts a function on the window,
 * `bloomReaderPostToNative`, which passes a message to `ReactNativeWebView.postMessage` together with the per-launch
 * token (packages/mobile/src/util/WebviewUtil.ts). The page's transport takes that function off the window and posts
 * with it. The window's own `postMessage` stays the browser's, so that what Bloom Player posts from its frame to the
 * book list (`window.parent.postMessage`) arrives there as a "message" event. An old Android System WebView, such as
 * Chrome 69, can run the bridge script in the previous page instead, so the host runs it again when the page has
 * loaded; until then the page keeps its messages, and the script sends them when it calls `bloomReader.bridgeReady`.
 *
 * Native to page: the host injects webViewDeliveryScript(message), which calls `window.bloomReader.receive`.
 */

/** The origins from which the app serves its pages on one platform (modules/app-origin in packages/mobile). */
export type AppOrigins = {
    /** The app's own pages, the book list and Bloom Player, and the thumbnails. */
    app: string;
    /**
     * The open book, apart from the app's own pages, so that a book's script, such as an activity's, can reach neither
     * the book list nor the bridge's script.
     */
    book: string;
};

/** On Android they are on the domain that Google keeps for WebViewAssetLoader, so they never reach a real server. */
export const ANDROID_ORIGINS: AppOrigins = {
    app: "https://appassets.androidplatform.net",
    book: "https://book.appassets.androidplatform.net",
};

/** On iOS they have a scheme of the app's own, because WebKit lets an app answer no `https:` request. */
export const IOS_ORIGINS: AppOrigins = { app: "bloomreader://app", book: "bloomreader://book" };

/** A script expression: whether the page is one of the app's own. */
export const IS_APP_PAGE = `(${JSON.stringify([ANDROID_ORIGINS.app, IOS_ORIGINS.app])}.indexOf(window.location.origin) >= 0)`;

/** The last line of every script that the native host injects into the WebView. */
export const SCRIPT_LAST_LINE =
    "true; // note: this is required, or you'll sometimes get silent failures";

/** What the frontend puts on its window for the native host to call. */
export type BloomReaderWindowObject = {
    receive(message: string): void;
    /** The bridge script calls this when it has given the page `bloomReaderPostToNative` after the page's own code started. */
    bridgeReady?(): void;
};

type PageWindow = {
    postMessage(message: string, targetOrigin?: string): void;
    bloomReader?: BloomReaderWindowObject;
    /** Present only in a React Native WebView. */
    ReactNativeWebView?: unknown;
    /** What the bridge script gives the page to post to native with. The transport takes it off the window. */
    bloomReaderPostToNative?: (message: string) => void;
};

/** The frontend's half. Call it once, in the app's page. */
export function createWebViewPageTransport(
    page: PageWindow = window as unknown as PageWindow
): Transport {
    const listeners = new Listeners();
    // Taken off the window, so that nothing else in the page, such as a book's script in Bloom Player's frame, finds
    // it there.
    const takePost = () => {
        const post = page.bloomReaderPostToNative;
        delete page.bloomReaderPostToNative;
        return post;
    };
    let post = takePost();
    // In a React Native WebView, the page cannot reach the host until the bridge script has run, so messages wait for
    // it. Anywhere else, no bridge script will come, so they go to window.postMessage at once.
    let waiting: string[] | undefined =
        page.ReactNativeWebView !== undefined && !post ? [] : undefined;
    const send = (message: string) => (post ? post(message) : page.postMessage(message));
    page.bloomReader = {
        receive: (message: string) => listeners.deliver(String(message)),
        bridgeReady: () => {
            if (!waiting) return;
            post = takePost();
            const messages = waiting;
            waiting = undefined;
            messages.forEach(send);
        },
    };
    return {
        send: (message) => {
            if (waiting) waiting.push(message);
            else send(message);
        },
        onMessage: (callback) => listeners.add(callback),
    };
}

/**
 * The script with which the native host delivers one message to the page. It is a single call whose one argument is
 * the message as a JavaScript string literal, so nothing in the message, such as a book title, can end the call and
 * run as script. It does nothing unless the page is one of the app's own (IS_APP_PAGE), because the WebView may be showing
 * a remote page by the time a message goes, and such a page could define `bloomReader` to catch it. A page cannot
 * redefine `location`. It is ES2016, which the oldest Android System WebView that the app supports (Chrome 54) parses.
 */
export function webViewDeliveryScript(message: string): string {
    return `if (${IS_APP_PAGE} && window.bloomReader && typeof window.bloomReader.receive === "function") { window.bloomReader.receive(${scriptStringLiteral(message)}); }
${SCRIPT_LAST_LINE}`;
}

/** The text as a JavaScript string literal, which nothing in the text can end. */
function scriptStringLiteral(text: string): string {
    // JSON is valid JavaScript since ES2019, and these two characters are the reason it was not before.
    return JSON.stringify(String(text))
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
}
