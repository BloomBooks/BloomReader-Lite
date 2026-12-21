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
 * On the book list, while books are selected (`selecting`), Back clears the selection, as it closes the existing Bloom
 * Reader's action mode. While the navigation drawer is open (`drawerOpen`), Back closes it, as in the existing Bloom
 * Reader. Otherwise, while the book list shows a shelf (`shelfOpen`), Back goes to the shelf's parent, as it finishes
 * the existing Bloom Reader's shelf screen.
 */
export function backAction(
    screen: Screen,
    canGoBack: boolean,
    selecting: boolean,
    drawerOpen: boolean,
    shelfOpen: boolean
):
    | "leave-app"
    | "end-selection"
    | "close-drawer"
    | "close-shelf"
    | "show-book-list"
    | "back-in-library" {
    if (screen === "book-list") {
        if (drawerOpen) return "close-drawer";
        if (selecting) return "end-selection";
        return shelfOpen ? "close-shelf" : "leave-app";
    }
    return screen === "library" && canGoBack ? "back-in-library" : "show-book-list";
}
