import { expect, test } from "vite-plus/test";
import { backAction, loadsInApp, opensInDeviceBrowser } from "./Screen";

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

test.each([
    ["file:///cache/www/bloom-player/bloomplayer.htm?url=x", false, true],
    ["file:///cache/www/bloom-player/bloomplayer.htm?url=x", true, true],
    // The app's pages and the open book on the Android app's origins.
    ["https://appassets.androidplatform.net/www/index.html", false, true],
    ["https://appassets.androidplatform.net/www/bloom-player/bloomplayer.htm?url=x", true, true],
    ["https://book.appassets.androidplatform.net/activities/Unit%201/index.html", true, true],
    // Another subdomain is not the app's.
    ["https://other.appassets.androidplatform.net/x", true, false],
    ["https://alpha.bloomlibrary.org/app-hosted-v1/langs", false, false],
    // A link in the book that is open.
    ["https://example.org/more", true, false],
    ["http://example.org/more", true, false],
    ["mailto:someone@example.org", true, false],
    ["about:blank", false, true],
] as const)("the app's WebView loads %s itself, while a book is open is %s: %s", (url, readerOpen, loads) => {
    expect(loadsInApp(url, readerOpen)).toBe(loads);
});
