import { describe, expect, test } from "vite-plus/test";
import {
    BridgeAccess,
    bridgeAccess,
    mayHandle,
    mayHandleBloomPlayerMessage,
} from "./bridgeAccess";

const iosWebRoot =
    "file:///var/mobile/Containers/Data/Application/0C6A1B2E-0000-4000-8000-000000000000/Library/Caches/www";
const androidWebRoot = "file:///data/user/0/org.sil.bloom.reader.preview/cache/www";

describe("bridgeAccess with what Android gives", () => {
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
        expect(
            bridgeAccess(url, hasToken, androidWebRoot, "book-list")
        ).toBe(expected);
    });
});

describe("bridgeAccess with what iOS gives", () => {
    test.each<[string | null | undefined, boolean, BridgeAccess]>([
        [`${iosWebRoot}/index.html?booksUrlRoot=x&visit=2`, true, "full"],
        [`${iosWebRoot}/index.html?booksUrlRoot=x&visit=2`, false, "none"],
        // Bloom Player's own URL gets only Bloom Player's access, even before the screen catches up.
        [`${iosWebRoot}/bloom-player/bloomplayer.htm?url=x`, true, "player"],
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
        ["file://", true, "none"],
        ["https://alpha.bloomlibrary.org/app-hosted-v1/langs", false, "library"],
        ["https://example.com/page", true, "none"],
        ["about:blank", true, "none"],
        ["", true, "none"],
        [null, true, "none"],
        [undefined, true, "none"],
    ])("%s, with token %s, gets %s", (url, hasToken, expected) => {
        expect(bridgeAccess(url, hasToken, iosWebRoot, "book-list")).toBe(
            expected
        );
    });

    test("a web root folder given with a trailing slash works the same", () => {
        expect(
            bridgeAccess(
                `${iosWebRoot}/index.html`,
                true,
                `${iosWebRoot}/`,
                "book-list"
            )
        ).toBe("full");
    });
});

describe("bridgeAccess while the WebView shows Bloom Player", () => {
    // A book's script runs in Bloom Player's page and can post through the bridge script, token and all.
    test.each<[string, string, boolean, BridgeAccess]>([
        ["Android", "null", true, "player"],
        ["Android", "null", false, "none"],
        ["Android", `${androidWebRoot}/bloom-player/bloomplayer.htm?url=x`, true, "player"],
        ["Android", "https://alpha.bloomlibrary.org", false, "library"],
        ["iOS", `${iosWebRoot}/bloom-player/bloomplayer.htm?url=x`, true, "player"],
        ["iOS", `${iosWebRoot}/bloom-player/bloomplayer.htm?url=x`, false, "none"],
        // The book list's URL, posted while the screen still says Bloom Player, gets no more than Bloom Player.
        ["iOS", `${iosWebRoot}/index.html?visit=2`, true, "player"],
        ["iOS", "https://example.com", true, "none"],
    ])("on %s, %s with token %s gets %s", (platform, url, hasToken, expected) => {
        const webRoot = platform === "iOS" ? iosWebRoot : androidWebRoot;
        expect(bridgeAccess(url, hasToken, webRoot, "book")).toBe(expected);
    });

    test("the app's pages get no more than Bloom Player's access while the library is shown", () => {
        expect(bridgeAccess("null", true, androidWebRoot, "library")).toBe(
            "player"
        );
    });
});

describe("mayHandle", () => {
    test.each<[BridgeAccess, unknown, boolean]>([
        ["full", "getThumbnail", true],
        ["full", "showBookList", true],
        ["full", "consoleLog", true],
        ["full", "getBookCollection", true],
        ["full", "openBook", true],
        ["player", "consoleLog", true],
        ["player", "showBookList", true],
        ["player", "getBookCollection", false],
        ["player", "getThumbnail", false],
        ["player", "openBook", false],
        ["player", "backButtonClicked", false],
        ["player", "toString", false],
        ["player", undefined, false],
        ["library", "showBookList", true],
        ["library", "go_home", false],
        ["library", "getThumbnail", false],
        ["library", "getBookCollection", false],
        ["library", "openBook", false],
        ["library", "consoleLog", false],
        ["library", "backButtonClicked", false],
        ["library", undefined, false],
        ["none", "showBookList", false],
        ["none", "getThumbnail", false],
        ["none", "consoleLog", false],
    ])("%s access, %s: %s", (access, method, expected) => {
        expect(mayHandle(access, method)).toBe(expected);
    });
});

describe("mayHandleBloomPlayerMessage", () => {
    test.each<[BridgeAccess, boolean]>([
        ["full", true],
        ["player", true],
        ["library", false],
        ["none", false],
    ])("%s access: %s", (access, expected) => {
        expect(mayHandleBloomPlayerMessage(access)).toBe(expected);
    });
});
