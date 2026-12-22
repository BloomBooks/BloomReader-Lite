import { ANDROID_APP_ORIGIN, ANDROID_BOOK_ORIGIN } from "bloom-reader-shared/bridge/webView";

/**
 * What the app shows: the book list, with any book open in Bloom Player's frame over it, or Bloom Library, which covers
 * the book list.
 */
export type Screen = "book-list" | "library";

/**
 * What the app's WebView does with a page that it is about to load: one of the app's pages loads, as the book list,
 * Bloom Player and the open book's pages do, as `file://` pages or from the app's origins on Android; while a book is
 * open, any other page opens in the device's browser, as a link in a book does in the existing Bloom Reader; otherwise
 * a web page is Bloom Library, which the book list's "Get more books" goes to, and opens in a WebView of its own. Android reports a navigation in Bloom Player's frame as one of the top page, so only
 * whether a book is open tells the two apart.
 */
export function appNavigation(url: string, readerOpen: boolean): "load" | "device-browser" | "library" {
    const { protocol, origin } = new URL(url);
    if (protocol === "file:" || origin === ANDROID_APP_ORIGIN || origin === ANDROID_BOOK_ORIGIN) return "load";
    if (readerOpen) return "device-browser";
    return protocol === "https:" || protocol === "http:" ? "library" : "load";
}

/**
 * Whether a link in Bloom Library opens in the device's browser instead of in the app: one whose query has
 * `external=true`, as in the existing Bloom Reader.
 */
export function opensInDeviceBrowser(url: string): boolean {
    try {
        return new URL(url).searchParams.get("external") === "true";
    } catch {
        return false;
    }
}

/**
 * Decides what Android's built-in system Back button does on each screen. It is not about an on-screen button: the
 * library screen's back arrow (LibraryBar) does the same as the system button, and so does the shelf screen's, which
 * the book list's page handles itself.
 * In the library, Back goes to the page before; on the library's first page, where the WebView cannot go back,
 * it shows the book list, as Bloom Reader does.
 * On the book list, while the page shows something that Back closes (`pageHandlesBack`: a book, a dialog, the
 * navigation drawer, a selection or a shelf), the page closes it, in the order of the existing Bloom Reader. Otherwise
 * Back leaves the app.
 */
export function backAction(
    screen: Screen,
    canGoBack: boolean,
    pageHandlesBack: boolean
): "leave-app" | "back-in-page" | "show-book-list" | "back-in-library" {
    if (screen === "book-list") return pageHandlesBack ? "back-in-page" : "leave-app";
    return canGoBack ? "back-in-library" : "show-book-list";
}
