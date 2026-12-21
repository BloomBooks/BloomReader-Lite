import { Listeners, Transport } from "./transport";

/**
 * The two halves of the transport between the frontend in a React Native WebView and the native host.
 *
 * Page to native: the page calls `window.postMessage(message)`. In the app's own (file://) pages the host's bridge
 * script has replaced that function with one that passes the message to `ReactNativeWebView.postMessage` together with
 * the per-launch token (packages/mobile/src/util/WebviewUtil.ts).
 *
 * Native to page: the host injects webViewDeliveryScript(message), which calls `window.bloomReader.receive`.
 */

/** The last line of every script that the native host injects into the WebView. */
export const SCRIPT_LAST_LINE =
    "true; // note: this is required, or you'll sometimes get silent failures";

/** What the frontend puts on its window for the native host to call. */
export type BloomReaderWindowObject = {
    receive(message: string): void;
};

type PageWindow = {
    postMessage(message: string, targetOrigin?: string): void;
    bloomReader?: BloomReaderWindowObject;
};

/** The frontend's half. Call it once, in the app's page. */
export function createWebViewPageTransport(
    page: PageWindow = window as unknown as PageWindow
): Transport {
    const listeners = new Listeners();
    page.bloomReader = {
        receive: (message: string) => listeners.deliver(String(message)),
    };
    return {
        send: (message) => page.postMessage(message),
        onMessage: (callback) => listeners.add(callback),
    };
}

/**
 * SPIKE (BL-17544): the origin from which the Android app serves its own pages (see the AppOrigin module).
 * WebViewAssetLoader's default domain, which Google keeps for this use, so it never reaches a real server.
 */
export const ANDROID_APP_ORIGIN = "https://appassets.androidplatform.net";

/** SPIKE (BL-17544): the origin from which the Android app serves the open book, apart from its own pages. */
export const ANDROID_BOOK_ORIGIN = "https://book.appassets.androidplatform.net";

/** A script expression: whether the page is one of the app's own (file://, or the Android app origin). */
export const IS_APP_PAGE = `(window.location.protocol === "file:" || window.location.origin === ${JSON.stringify(ANDROID_APP_ORIGIN)})`;

/**
 * The script with which the native host delivers one message to the page. It is a single call whose one argument is
 * the message as a JavaScript string literal, so nothing in the message, such as a book title, can end the call and
 * run as script. It does nothing unless the page is one of the app's own (file://), because the WebView may be showing
 * a remote page by the time a message goes, and such a page could define `bloomReader` to catch it. A page cannot
 * redefine `location`.
 */
export function webViewDeliveryScript(message: string): string {
    // JSON is valid JavaScript since ES2019, and these two characters are the reason it was not before.
    const literal = JSON.stringify(String(message))
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
    return `if (${IS_APP_PAGE}) { window.bloomReader?.receive?.(${literal}); }
${SCRIPT_LAST_LINE}`;
}
