import { describe, expect, test } from "vite-plus/test";
import { BridgeAccess, bridgeAccess, mayHandle } from "./bridgeAccess";

const iosWebRoot =
    "file:///var/mobile/Containers/Data/Application/0C6A1B2E-0000-4000-8000-000000000000/Library/Caches/www";

describe("bridgeAccess on Android", () => {
    test.each<[string | null | undefined, BridgeAccess]>([
        ["file://", "full"],
        // On a current WebView, Android gives only an origin. A full file URL comes only from the old fallback, which
        // gives the top frame's URL whichever frame posted, so it is not trusted.
        ["file:///data/user/0/org.sil.bloom.reader.preview/cache/www/index.html", "none"],
        ["https://alpha.bloomlibrary.org", "library"],
        ["https://bloomlibrary.org", "library"],
        ["https://dev-alpha.bloomlibrary.org", "library"],
        ["http://alpha.bloomlibrary.org", "none"],
        ["https://bloomlibrary.org:8443", "none"],
        ["https://bloomlibrary.org.example.com", "none"],
        ["https://evilbloomlibrary.org", "none"],
        ["https://example.com", "none"],
        ["null", "none"],
        ["about:blank", "none"],
        ["about:srcdoc", "none"],
        ["data:text/html,<p>hi</p>", "none"],
        ["", "none"],
        [null, "none"],
        [undefined, "none"],
        ["not a url", "none"],
    ])("%s gets %s", (url, expected) => {
        expect(bridgeAccess(url, "android", iosWebRoot)).toBe(expected);
    });
});

describe("bridgeAccess on iOS", () => {
    test.each<[string | null | undefined, BridgeAccess]>([
        [`${iosWebRoot}/index.html?booksUrlRoot=x&visit=2`, "full"],
        [`${iosWebRoot}/bloom-player/bloomplayer.htm?url=x`, "full"],
        [`${iosWebRoot}/`, "full"],
        // A book's own pages are in the book's folder, not in the app's.
        [
            "file:///var/mobile/Containers/Data/Application/0C6A1B2E-0000-4000-8000-000000000000/Library/Caches/books/x/book.htm",
            "none",
        ],
        [`${iosWebRoot}/../books/x/book.htm`, "none"],
        [`${iosWebRoot}/%2e%2e/books/x/book.htm`, "none"],
        [`${iosWebRoot}-other/index.html`, "none"],
        [iosWebRoot, "none"],
        ["file://", "none"],
        ["https://alpha.bloomlibrary.org/app-hosted-v1/langs", "library"],
        ["https://example.com/page", "none"],
        ["null", "none"],
        ["about:blank", "none"],
        ["", "none"],
        [null, "none"],
        [undefined, "none"],
    ])("%s gets %s", (url, expected) => {
        expect(bridgeAccess(url, "ios", iosWebRoot)).toBe(expected);
    });

    test("a web root folder given with a trailing slash works the same", () => {
        expect(
            bridgeAccess(`${iosWebRoot}/index.html`, "ios", `${iosWebRoot}/`)
        ).toBe("full");
    });
});

test("another platform gets no full access from a file URL", () => {
    expect(bridgeAccess("file://", "web", iosWebRoot)).toBe("none");
});

describe("mayHandle", () => {
    test.each<[BridgeAccess, unknown, boolean]>([
        ["full", "get-thumbnail", true],
        ["full", "go_home", true],
        ["library", "go_home", true],
        ["library", "get-thumbnail", false],
        ["library", "get-book-collection", false],
        ["library", "console-log", false],
        ["library", "backButtonClicked", false],
        ["library", undefined, false],
        ["none", "go_home", false],
        ["none", "get-thumbnail", false],
    ])("%s access, %s: %s", (access, messageType, expected) => {
        expect(mayHandle(access, messageType)).toBe(expected);
    });
});
