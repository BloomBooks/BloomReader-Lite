import { expect, test } from "vite-plus/test";
import { backAction, opensInDeviceBrowser, screenAt } from "./Screen";

test.each([
    ["file:///cache/web/index.html?booksUrlRoot=file%3A%2F%2F", "book-list"],
    [
        "file:///cache/web/bloom-player/bloomplayer.htm?url=file%3A%2F%2F",
        "book",
    ],
    ["https://alpha.bloomlibrary.org/app-hosted-v1/langs", "library"],
    // Bloom Library shows its books in a Bloom Player of its own.
    ["https://bloomlibrary.org/bloom-player/bloomplayer.htm", "library"],
    ["about:blank", "book-list"],
])("%s is the %s screen", (url, screen) => {
    expect(screenAt(url)).toBe(screen);
});

test.each([
    ["book-list", false, "leave-app"],
    ["book", false, "show-book-list"],
    ["book", true, "show-book-list"],
    ["library", true, "back-in-library"],
    // On the library's first page, the WebView has no page before it.
    ["library", false, "show-book-list"],
] as const)(
    "Back on the %s screen, when the WebView can go back is %s, does %s",
    (screen, canGoBack, action) => {
        expect(backAction(screen, canGoBack, false, false, false)).toBe(action);
    }
);

test.each([
    ["book-list", true, "end-selection"],
    ["book-list", false, "leave-app"],
    // Only the book list selects books.
    ["book", true, "show-book-list"],
    ["library", true, "show-book-list"],
] as const)(
    "Back on the %s screen, when books are selected is %s, does %s",
    (screen, selecting, action) => {
        expect(backAction(screen, false, selecting, false, false)).toBe(action);
    }
);

test.each([
    ["book-list", false, "close-drawer"],
    ["book-list", true, "close-drawer"],
    // Only the book list has the drawer.
    ["book", false, "show-book-list"],
    ["library", false, "show-book-list"],
] as const)(
    "Back on the %s screen with the drawer open, when books are selected is %s, does %s",
    (screen, selecting, action) => {
        expect(backAction(screen, false, selecting, true, false)).toBe(action);
    }
);

test.each([
    // The drawer, then the selection, close before the shelf does.
    [false, false, "close-shelf"],
    [true, false, "end-selection"],
    [false, true, "close-drawer"],
] as const)(
    "Back on the book list showing a shelf, when books are selected is %s and the drawer is open is %s, does %s",
    (selecting, drawerOpen, action) => {
        expect(backAction("book-list", false, selecting, drawerOpen, true)).toBe(action);
    }
);

test.each(["book", "library"] as const)(
    "Back on the %s screen shows the book list, though the book list shows a shelf",
    (screen) => {
        expect(backAction(screen, false, false, false, true)).toBe("show-book-list");
    }
);

test.each([
    ["https://example.org/donate?external=true", true],
    ["https://bloomlibrary.org/about?lang=fr&external=true", true],
    ["https://bloomlibrary.org/about?external=false", false],
    ["https://bloomlibrary.org/about?external=TRUE", false],
    ["https://alpha.bloomlibrary.org/app-hosted-v1/langs", false],
    ["not a url", false],
])("a link to %s opens in the device's browser: %s", (url, external) => {
    expect(opensInDeviceBrowser(url)).toBe(external);
});
