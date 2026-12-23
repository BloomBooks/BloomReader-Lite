import { describe, expect, test } from "vite-plus/test";
import { appNavigation, backAction, type Navigation, opensInDeviceBrowser } from "./Screen";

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

/** A navigation as a release build on Android gives each one, with neither isTopFrame nor a navigationType. */
const onAndroid = (url: string) => ({ url }) as Navigation;
/** A navigation of the page itself, as iOS gives it. */
const ofPage = (url: string): Navigation => ({ url, navigationType: "other", isTopFrame: true });
/** What iOS says about a page that loads in a frame. */
const ofFrame = (url: string, navigationType = "other"): Navigation => ({
    url,
    navigationType,
    isTopFrame: false,
    hasTargetFrame: true,
});

describe("a page in Bloom Library", () => {
    test.each([
        ["https://example.org/donate?external=true", true],
        ["https://bloomlibrary.org/about?lang=fr&external=true", true],
        ["https://bloomlibrary.org/about?external=false", false],
        ["https://bloomlibrary.org/about?external=TRUE", false],
        ["https://alpha.bloomlibrary.org/app-hosted-v1/langs", false],
        ["not a url", false],
    ])("%s opens in the device's browser on both platforms: %s", (url, external) => {
        expect(opensInDeviceBrowser(onAndroid(url), "android")).toBe(external);
        expect(opensInDeviceBrowser(ofPage(url), "ios")).toBe(external);
    });

    test.each([
        ["https://example.org/more", true],
        ["http://example.org/more", true],
        ["https://bloomlibrary.org.example.com/", true],
        ["https://s3.amazonaws.com/BloomLibraryBooks/x/1/The+Moon.bloompub", false],
        ["https://api.bloomlibrary.org/v1/fs/upload/x/The+Moon.bloompub", false],
        ["https://example.org/Animals.bloomshelf?x=1", false],
        ["about:blank", false],
    ])("%s, on another site, opens in the device's browser on iOS: %s; on Android it stays", (url, opens) => {
        expect(opensInDeviceBrowser(ofPage(url), "ios")).toBe(opens);
        expect(opensInDeviceBrowser(onAndroid(url), "android")).toBe(false);
    });

    test("another site in a frame of Bloom Library stays there, and one that a link opens in a new window does not", () => {
        expect(opensInDeviceBrowser(ofFrame("https://player.vimeo.com/video/1"), "ios")).toBe(false);
        const newWindow = { ...ofFrame("https://example.org/more", "click"), hasTargetFrame: false };
        expect(opensInDeviceBrowser(newWindow, "ios")).toBe(true);
    });
});

describe("the app's WebView", () => {
    test.each([
        ["https://appassets.androidplatform.net/www/index.html", false, "app"],
        ["https://appassets.androidplatform.net/www/bloom-player/bloomplayer.htm?url=x", true, "app"],
        ["https://book.appassets.androidplatform.net/activities/Unit%201/index.html", true, "app"],
        ["bloomreader://app/www/index.html", false, "app"],
        // Another subdomain, or host, is not the app's.
        ["https://other.appassets.androidplatform.net/x", true, "browser"],
        ["bloomreader://other/x", true, "browser"],
        ["https://alpha.bloomlibrary.org/app-hosted-v1/langs", false, "browser"],
        // A link in the book that is open.
        ["https://example.org/more", true, "browser"],
        ["http://example.org/more", true, "browser"],
        ["mailto:someone@example.org", true, "browser"],
        ["about:blank", false, "app"],
    ] as const)("given the page %s, while a book is open is %s: %s", (url, readerOpen, does) => {
        expect(appNavigation(ofPage(url), readerOpen)).toBe(does);
        expect(appNavigation(onAndroid(url), readerOpen)).toBe(does);
    });

    test.each([
        ["bloomreader://app/www/bloom-player/bloomplayer.htm?url=x", "other", "app"],
        ["bloomreader://book/activities/Unit%201/index.html", "other", "app"],
        ["about:srcdoc", "other", "app"],
        ["blob:bloomreader://book/1", "other", "app"],
        // A website that a book shows in a frame, and one that the user taps a link to there.
        ["https://example.org/widget", "other", "none"],
        ["https://example.org/more", "click", "browser"],
        ["mailto:someone@example.org", "click", "browser"],
    ] as const)("given %s in a frame of the open book, reached by %s: %s", (url, navigationType, does) => {
        expect(appNavigation(ofFrame(url, navigationType), true)).toBe(does);
    });

    test("opens a link of a book that asks for a new window in the device's browser", () => {
        const newWindow = { ...ofFrame("https://example.org/more"), hasTargetFrame: false };
        expect(appNavigation(newWindow, true)).toBe("browser");
    });
});
