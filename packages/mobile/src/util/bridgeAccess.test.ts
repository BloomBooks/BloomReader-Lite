import { describe, expect, test } from "vite-plus/test";
import { BridgeAccess, bridgeAccess, mayHandle } from "./bridgeAccess";

const iosWebRoot =
    "file:///var/mobile/Containers/Data/Application/0C6A1B2E-0000-4000-8000-000000000000/Library/Caches/www";
const androidWebRoot = "file:///data/user/0/org.sil.bloom.reader.preview/cache/www";

describe("bridgeAccess on Android", () => {
    test.each<[string | null | undefined, boolean, BridgeAccess]>([
        // What a current WebView gives for the app's own pages, and also for a sandboxed iframe or a data: page.
        ["null", true, "full"],
        ["null", false, "none"],
        // What an old WebView gives: the top page's URL.
        [`${androidWebRoot}/index.html?visit=1`, true, "full"],
        [`${androidWebRoot}/index.html?visit=1`, false, "none"],
        ["file:///data/user/0/org.sil.bloom.reader.preview/files/Books/x/book.htm", true, "none"],
        ["file://", true, "none"],
        ["https://alpha.bloomlibrary.org", false, "library"],
        // A remote page cannot have the token, and having it would not raise its access.
        ["https://alpha.bloomlibrary.org", true, "library"],
        ["https://bloomlibrary.org", false, "library"],
        ["https://dev-alpha.bloomlibrary.org", false, "library"],
        ["http://alpha.bloomlibrary.org", false, "none"],
        ["https://bloomlibrary.org:8443", false, "none"],
        ["https://bloomlibrary.org.example.com", false, "none"],
        ["https://evilbloomlibrary.org", false, "none"],
        ["https://example.com", true, "none"],
        ["about:blank", true, "none"],
        ["about:srcdoc", true, "none"],
        ["data:text/html,<p>hi</p>", true, "none"],
        ["", true, "none"],
        [null, true, "none"],
        [undefined, true, "none"],
        ["not a url", true, "none"],
    ])("%s, with token %s, gets %s", (url, hasToken, expected) => {
        expect(bridgeAccess(url, hasToken, "android", androidWebRoot)).toBe(
            expected
        );
    });
});

describe("bridgeAccess on iOS", () => {
    test.each<[string | null | undefined, boolean, BridgeAccess]>([
        [`${iosWebRoot}/index.html?booksUrlRoot=x&visit=2`, true, "full"],
        [`${iosWebRoot}/index.html?booksUrlRoot=x&visit=2`, false, "none"],
        [`${iosWebRoot}/bloom-player/bloomplayer.htm?url=x`, true, "full"],
        [`${iosWebRoot}/`, true, "full"],
        // A book's own pages are in the book's folder, not in the app's.
        [
            "file:///var/mobile/Containers/Data/Application/0C6A1B2E-0000-4000-8000-000000000000/Library/Caches/currentbook/book.htm",
            true,
            "none",
        ],
        [`${iosWebRoot}/../currentbook/book.htm`, true, "none"],
        [`${iosWebRoot}/%2e%2e/currentbook/book.htm`, true, "none"],
        [`${iosWebRoot}-other/index.html`, true, "none"],
        [iosWebRoot, true, "none"],
        ["null", true, "none"],
        ["file://", true, "none"],
        ["https://alpha.bloomlibrary.org/app-hosted-v1/langs", false, "library"],
        ["https://example.com/page", true, "none"],
        ["about:blank", true, "none"],
        ["", true, "none"],
        [null, true, "none"],
        [undefined, true, "none"],
    ])("%s, with token %s, gets %s", (url, hasToken, expected) => {
        expect(bridgeAccess(url, hasToken, "ios", iosWebRoot)).toBe(expected);
    });

    test("a web root folder given with a trailing slash works the same", () => {
        expect(
            bridgeAccess(`${iosWebRoot}/index.html`, true, "ios", `${iosWebRoot}/`)
        ).toBe("full");
    });
});

test("another platform gets no full access", () => {
    expect(bridgeAccess("null", true, "web", iosWebRoot)).toBe("none");
    expect(
        bridgeAccess(`${iosWebRoot}/index.html`, true, "web", iosWebRoot)
    ).toBe("none");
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
