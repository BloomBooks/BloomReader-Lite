import { ANDROID_APP_ORIGIN, ANDROID_BOOK_ORIGIN } from "@shared/bridge/webView";

/** What the app's one WebView is showing. */
export type Screen = "book-list" | "book" | "library";

export function screenAt(url: string): Screen {
    const { protocol, pathname, origin } = new URL(url);
    const isAppPage = origin === ANDROID_APP_ORIGIN || origin === ANDROID_BOOK_ORIGIN;
    if (!isAppPage && (protocol === "http:" || protocol === "https:")) return "library";
    return pathname.endsWith("/bloomplayer.htm") ? "book" : "book-list";
}

/**
 * Decides what Android's built-in system Back button does on each screen. It is not about an on-screen button:
 * the app shows a back arrow of its own only on the library screen (LibraryBar), where the arrow does the same as
 * the system button, and the book list has none, as in Bloom Reader.
 * In the library, Back goes to the page before; on the library's first page, where the WebView cannot go back,
 * it shows the book list, as Bloom Reader does.
 */
export function backAction(
    screen: Screen,
    canGoBack: boolean
): "leave-app" | "show-book-list" | "back-in-library" {
    if (screen === "book-list") return "leave-app";
    return screen === "library" && canGoBack ? "back-in-library" : "show-book-list";
}
