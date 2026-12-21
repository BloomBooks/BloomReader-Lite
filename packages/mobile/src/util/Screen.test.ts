import { expect, test } from "vite-plus/test";
import { backAction, opensInDeviceBrowser } from "./Screen";

test.each([
    ["book-list", false, "leave-app"],
    ["library", true, "back-in-library"],
    // On the library's first page, the WebView has no page before it.
    ["library", false, "show-book-list"],
] as const)(
    "Back on the %s screen, when the WebView can go back is %s, does %s",
    (screen, canGoBack, action) => {
        expect(backAction(screen, canGoBack, false)).toBe(action);
    }
);

test.each([
    ["book-list", true, "back-in-page"],
    ["book-list", false, "leave-app"],
    // Only the book list has a book, dialog, drawer, selection or shelf that Back closes.
    ["library", true, "show-book-list"],
] as const)(
    "Back on the %s screen, when the book list said that it handles Back is %s, does %s",
    (screen, pageHandlesBack, action) => {
        expect(backAction(screen, false, pageHandlesBack)).toBe(action);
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
