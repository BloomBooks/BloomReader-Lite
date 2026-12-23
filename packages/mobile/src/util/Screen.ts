import { ANDROID_ORIGINS, IOS_ORIGINS } from "bloom-reader-shared/bridge/webView";
import { openedFileKind } from "bloom-reader-shared/books/openedFiles";
import { isBloomLibrary } from "./bridgeAccess";
import { originOf, parseUrl } from "./originOf";

/**
 * What the app shows: the book list, with any book open in Bloom Player's frame over it, or Bloom Library, which covers
 * the book list.
 */
export type Screen = "book-list" | "library";

/** A page that a WebView is about to load, as react-native-webview's onShouldStartLoadWithRequest gives it. */
export type Navigation = {
    url: string;
    /** Android leaves out this and `isTopFrame`, although react-native-webview's type says that they are always there. */
    navigationType?: string;
    isTopFrame?: boolean;
    /** Only on iOS: false for a link that opens a new window, which then opens in this one. */
    hasTargetFrame?: boolean;
};

/**
 * Whether a navigation takes the place of the page that the WebView shows. On Android each one that the app hears of
 * does, and says nothing about frames; iOS also asks about each page that loads in a frame.
 */
const replacesPage = ({ isTopFrame, hasTargetFrame }: Navigation) =>
    isTopFrame !== false || hasTargetFrame === false;

const APP_ORIGINS = [ANDROID_ORIGINS, IOS_ORIGINS].flatMap(({ app, book }) => [app, book]);

/**
 * What the app's WebView does with a page: `app` loads it, `browser` opens it in the device's browser, and `none` does
 * nothing. The app's own pages load: the book list, Bloom Player and the open book's pages, from the app's origins. A
 * website never does, because a link in a book opens in the browser in the existing Bloom Reader, and because the app's
 * pages hold the bridge, and a website must not take their place. While a book is open, nor does any other link, such
 * as a mailto: address.
 *
 * A frame in a book may show a page that needs no server, such as `about:srcdoc`. A website in a frame is refused, as
 * modules/app-origin refuses each request to a server, and it opens in the browser only when the user tapped a link to
 * it.
 */
export function appNavigation(navigation: Navigation, readerOpen: boolean): "app" | "browser" | "none" {
    const { protocol } = new URL(navigation.url);
    if (APP_ORIGINS.includes(originOf(navigation.url) ?? "")) return "app";
    if (!replacesPage(navigation)) {
        if (["about:", "blob:", "data:"].includes(protocol)) return "app";
        return navigation.navigationType === "click" ? "browser" : "none";
    }
    return readerOpen || protocol === "https:" || protocol === "http:" ? "browser" : "app";
}

/**
 * Whether a page in Bloom Library opens in the device's browser instead of in the app: one whose query has
 * `external=true`, as in the existing Bloom Reader. On iOS a link to another site opens there too, so that the app
 * gives no unrestricted access to the web, which Apple's age rating asks about; a book or shelf from another site,
 * where Bloom Library keeps them, is a download.
 */
export function opensInDeviceBrowser(navigation: Navigation, os: string): boolean {
    const url = parseUrl(navigation.url);
    if (!url) return false;
    if (url.searchParams.get("external") === "true") return true;
    if (os !== "ios" || !replacesPage(navigation)) return false;
    const isWebsite = url.protocol === "https:" || url.protocol === "http:";
    return isWebsite && !isBloomLibrary(navigation.url) && !openedFileKind(url.pathname);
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
