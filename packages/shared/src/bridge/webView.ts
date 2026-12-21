import { Listeners, Transport } from "./transport";

/**
 * The two halves of the transport between the frontend in a React Native WebView and the native host.
 *
 * Page to native: the page calls `window.postMessage(message)`. In the app's own (file://) pages the host's bridge
 * script has replaced that function with one that passes the message to `ReactNativeWebView.postMessage` together with
 * the per-launch token (packages/mobile/src/util/WebviewUtil.ts). An old Android System WebView, such as Chrome 69,
 * can run that script in the previous page instead, so the host runs it again when the page has loaded; until then the
 * page keeps its messages, and the script sends them when it calls `bloomReader.bridgeReady`.
 *
 * Native to page: the host injects webViewDeliveryScript(message), which calls `window.bloomReader.receive`.
 */

/** The last line of every script that the native host injects into the WebView. */
export const SCRIPT_LAST_LINE =
    "true; // note: this is required, or you'll sometimes get silent failures";

/** What the frontend puts on its window for the native host to call. */
export type BloomReaderWindowObject = {
    receive(message: string): void;
    /** The bridge script calls this when it has replaced window.postMessage after the page's own code started. */
    bridgeReady?(): void;
};

type PageWindow = {
    postMessage(message: string, targetOrigin?: string): void;
    bloomReader?: BloomReaderWindowObject;
    /** Present only in a React Native WebView. */
    ReactNativeWebView?: unknown;
    /** The bridge script sets this when it has replaced window.postMessage. */
    bloomReaderBridgeReady?: boolean;
};

/** The frontend's half. Call it once, in the app's page. */
export function createWebViewPageTransport(
    page: PageWindow = window as unknown as PageWindow
): Transport {
    const listeners = new Listeners();
    // In a React Native WebView, the page's own window.postMessage cannot reach the host, so messages wait for the
    // bridge script. Anywhere else, nothing will replace window.postMessage, so they go to it at once.
    let waiting: string[] | undefined =
        page.ReactNativeWebView !== undefined && !page.bloomReaderBridgeReady ? [] : undefined;
    page.bloomReader = {
        receive: (message: string) => listeners.deliver(String(message)),
        bridgeReady: () => {
            if (!waiting) return;
            const messages = waiting;
            waiting = undefined;
            messages.forEach((message) => page.postMessage(message));
        },
    };
    return {
        send: (message) => {
            if (waiting) waiting.push(message);
            else page.postMessage(message);
        },
        onMessage: (callback) => listeners.add(callback),
    };
}

/**
 * The script with which the native host delivers one message to the page. It is a single call whose one argument is
 * the message as a JavaScript string literal, so nothing in the message, such as a book title, can end the call and
 * run as script. It does nothing unless the page is one of the app's own (file://), because the WebView may be showing
 * a remote page by the time a message goes, and such a page could define `bloomReader` to catch it. A page cannot
 * redefine `location`. It is ES2016, which the oldest Android System WebView that the app supports (Chrome 54) parses.
 */
export function webViewDeliveryScript(message: string): string {
    return `if (window.location.protocol === "file:" && window.bloomReader && typeof window.bloomReader.receive === "function") { window.bloomReader.receive(${scriptStringLiteral(message)}); }
${SCRIPT_LAST_LINE}`;
}

/** The text as a JavaScript string literal, which nothing in the text can end. */
export function scriptStringLiteral(text: string): string {
    // JSON is valid JavaScript since ES2019, and these two characters are the reason it was not before.
    return JSON.stringify(String(text))
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
}
