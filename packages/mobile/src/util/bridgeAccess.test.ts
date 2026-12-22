import { describe, expect, test } from "vite-plus/test";
import {
    BridgeAccess,
    bridgeAccess,
    mayHandle,
    topPageAfterNavigation,
} from "./bridgeAccess";

const iosWebRoot =
    "file:///var/mobile/Containers/Data/Application/0C6A1B2E-0000-4000-8000-000000000000/Library/Caches/www";
const androidWebRoot = "file:///data/user/0/org.sil.bloom.reader.preview/cache/www";
/** The top page's URL while the WebView shows the book list. */
const bookList = (webRoot: string) => `${webRoot}/index.html?booksUrlRoot=x`;
const bloomPlayer = (webRoot: string) => `${webRoot}/bloom-player/bloomplayer.htm?url=x`;

describe("bridgeAccess with what Android gives for file:// pages", () => {
    test.each<[string | null | undefined, boolean, BridgeAccess]>([
        // What a current WebView gives for the app's own pages, and also for a sandboxed iframe or a data: page.
        ["null", true, "full"],
        ["null", false, "none"],
        // What an old WebView gives: the top page's URL.
        [`${androidWebRoot}/index.html`, true, "full"],
        [`${androidWebRoot}/index.html`, false, "none"],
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
            bridgeAccess(url, hasToken, androidWebRoot, bookList(androidWebRoot))
        ).toBe(expected);
    });
});

describe("bridgeAccess with what Android gives for the app origin", () => {
    const appWebRoot = "https://appassets.androidplatform.net/www";
    test.each<[string | null | undefined, boolean, BridgeAccess]>([
        // What a current WebView gives for the app's own pages.
        ["https://appassets.androidplatform.net", true, "full"],
        ["https://appassets.androidplatform.net", false, "none"],
        // A book's frames, on the book's own origin, even with the token.
        ["https://book.appassets.androidplatform.net", true, "none"],
        // A sandboxed iframe or a data: page, which no longer shares an origin with the app's pages.
        ["null", true, "none"],
        // What an old WebView gives: the top page's URL.
        [`${appWebRoot}/index.html`, true, "full"],
        [`${appWebRoot}/index.html`, false, "none"],
        [`${appWebRoot}/bloom-player/bloomplayer.htm`, true, "none"],
        ["https://book.appassets.androidplatform.net/index.html", true, "none"],
        ["http://appassets.androidplatform.net", true, "none"],
        ["https://appassets.androidplatform.net:8443", true, "none"],
        ["file:///data/user/0/org.sil.bloom.reader.preview/cache/www/index.html", true, "none"],
        ["https://alpha.bloomlibrary.org", false, "library"],
    ])("%s, with token %s, gets %s", (url, hasToken, expected) => {
        expect(bridgeAccess(url, hasToken, appWebRoot, bookList(appWebRoot))).toBe(expected);
    });

    test("the app's pages get no access while the top page is not the book list", () => {
        expect(
            bridgeAccess("https://appassets.androidplatform.net", true, appWebRoot, bloomPlayer(appWebRoot))
        ).toBe("none");
        expect(
            bridgeAccess(
                "https://appassets.androidplatform.net",
                true,
                appWebRoot,
                "https://book.appassets.androidplatform.net/index.html"
            )
        ).toBe("none");
    });
});

describe("bridgeAccess with what iOS gives", () => {
    test.each<[string | null | undefined, boolean, BridgeAccess]>([
        [`${iosWebRoot}/index.html?booksUrlRoot=x`, true, "full"],
        [`${iosWebRoot}/index.html?booksUrlRoot=x`, false, "none"],
        // A frame that is not the book list's page gets nothing, even while the book list is on top.
        [`${iosWebRoot}/bloom-player/bloomplayer.htm?url=x`, true, "none"],
        [`${iosWebRoot}/`, true, "none"],
        [`${iosWebRoot}/other.html`, true, "none"],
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
        expect(
            bridgeAccess(url, hasToken, iosWebRoot, bookList(iosWebRoot))
        ).toBe(expected);
    });

    test("a web root folder given with a trailing slash works the same", () => {
        expect(
            bridgeAccess(
                `${iosWebRoot}/index.html`,
                true,
                `${iosWebRoot}/`,
                `${iosWebRoot}/index.html`
            )
        ).toBe("full");
    });
});

describe("bridgeAccess while the WebView shows a page that is not the book list", () => {
    // A book's script could send the WebView to any file:// page, where the bridge script gives it the token too.
    test.each<[string, string]>([
        ["Bloom Player's page", bloomPlayer(androidWebRoot)],
        ["a book's own page", "file:///data/user/0/org.sil.bloom.reader.preview/cache/currentbook/book.htm"],
        ["another page in the web root", `${androidWebRoot}/other.html`],
        ["a page in a folder below the web root", `${androidWebRoot}/sub/index.html`],
        ["the web root folder", `${androidWebRoot}/`],
        ["a page outside the web root with the same name", `${androidWebRoot}-other/index.html`],
        ["Bloom Library", "https://alpha.bloomlibrary.org"],
        ["a blob: page", "blob:null/0c6a1b2e-0000-4000-8000-000000000000"],
        ["an unreadable URL", "not a url"],
    ])("%s gives the app's pages no access", (_case, topPageUrl) => {
        expect(bridgeAccess("null", true, androidWebRoot, topPageUrl)).toBe(
            "none"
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
        ["library", "showBookList", true],
        ["library", "closeKeyboard", true],
        ["none", "closeKeyboard", false],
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

describe("topPageAfterNavigation", () => {
    const web = androidWebRoot;
    test("while a book is open, Bloom Player's page loading in its frame leaves the book list as the top page", () => {
        expect(topPageAfterNavigation(bookList(web), bloomPlayer(web), web, true)).toBe(bookList(web));
    });
    test("any other page that the WebView reports becomes the top page", () => {
        expect(topPageAfterNavigation(bookList(web), bloomPlayer(web), web, false)).toBe(bloomPlayer(web));
        expect(topPageAfterNavigation(bookList(web), `${web}/other.htm`, web, true)).toBe(`${web}/other.htm`);
        expect(topPageAfterNavigation(bloomPlayer(web), bookList(web), web, true)).toBe(bookList(web));
    });
});
