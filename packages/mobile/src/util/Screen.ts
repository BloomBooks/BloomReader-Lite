import { ANDROID_APP_ORIGIN, ANDROID_BOOK_ORIGIN } from "bloom-reader-shared/bridge/webView";

/**
 * What the app shows: the book list, with any book open in Bloom Player's frame over it, or Bloom Library, which covers
 * the book list.
 */
export type Screen = "book-list" | "library";

/**
 * Whether the app's WebView loads a page itself; any other opens in the device's browser. The app's own pages load: the
 * book list, Bloom Player and the open book's pages, as `file://` pages or from the app's origins on Android. A website
 * never does, because a link in a book opens in the browser in the existing Bloom Reader, and because the app's pages
 * hold the bridge, and a website must not take their place. While a book is open, nor does any other link, such as a
 * mailto: address.
 */
export function loadsInApp(url: string, readerOpen: boolean): boolean {
    const { protocol, origin } = new URL(url);
    if (protocol === "file:" || origin === ANDROID_APP_ORIGIN || origin === ANDROID_BOOK_ORIGIN) return true;
    return !readerOpen && protocol !== "https:" && protocol !== "http:";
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
