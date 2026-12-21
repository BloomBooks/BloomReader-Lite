import { BLOOM_PLAYER_PAGE } from "@shared/toBackend/bloomPlayerMessages";

/** What the app's one WebView is showing. */
export type Screen = "book-list" | "book" | "library";

export function screenAt(url: string): Screen {
    const { protocol, pathname } = new URL(url);
    if (protocol === "http:" || protocol === "https:") return "library";
    return pathname.endsWith(`/${BLOOM_PLAYER_PAGE}`) ? "book" : "book-list";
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
 * On the book list, while the page shows something that Back closes (`pageHandlesBack`: a dialog, the navigation
 * drawer, a selection or a shelf), the page closes it, in the order of the existing Bloom Reader. Otherwise Back
 * leaves the app.
 */
export function backAction(
    screen: Screen,
    canGoBack: boolean,
    pageHandlesBack: boolean
): "leave-app" | "back-in-page" | "show-book-list" | "back-in-library" {
    if (screen === "book-list") return pageHandlesBack ? "back-in-page" : "leave-app";
    return screen === "library" && canGoBack ? "back-in-library" : "show-book-list";
}
