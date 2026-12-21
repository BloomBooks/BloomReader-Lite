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
    /** SPIKE (player frame): what the host's bridge script gives the page to post to native (see WebviewUtil.ts). */
    bloomReaderPostToNative?: (message: string) => void;
};

/** The frontend's half. Call it once, in the app's page. */
export function createWebViewPageTransport(
    page: PageWindow = window as unknown as PageWindow
): Transport {
    const listeners = new Listeners();
    // SPIKE (player frame): taken before any frame exists, so that Bloom Player's frame cannot find it on its parent.
    const postToNative = page.bloomReaderPostToNative;
    delete page.bloomReaderPostToNative;
    page.bloomReader = {
        receive: (message: string) => listeners.deliver(String(message)),
    };
    return {
        send: (message) => (postToNative ? postToNative(message) : page.postMessage(message)),
        onMessage: (callback) => listeners.add(callback),
    };
}

/**
 * The script with which the native host delivers one message to the page. It is a single call whose one argument is
 * the message as a JavaScript string literal, so nothing in the message, such as a book title, can end the call and
 * run as script. It does nothing unless the page is one of the app's own (file://), because the WebView may be showing
 * a remote page by the time a message goes, and such a page could define `bloomReader` to catch it. A page cannot
 * redefine `location`.
 */
export function webViewDeliveryScript(message: string): string {
    return `if (window.location.protocol === "file:") { window.bloomReader?.receive?.(${scriptStringLiteral(message)}); }
${SCRIPT_LAST_LINE}`;
}

/** The text as a JavaScript string literal, which nothing in the text can end. */
export function scriptStringLiteral(text: string): string {
    // JSON is valid JavaScript since ES2019, and these two characters are the reason it was not before.
    return JSON.stringify(String(text))
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
}
