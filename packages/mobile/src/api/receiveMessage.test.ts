import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { MessageSender, receiveMessage, unwrap } from "./receiveMessage";

const webRoot = "https://appassets.androidplatform.net/www";
const token = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

const getThumbnail = JSON.stringify({
    kind: "request",
    id: "1",
    method: "getThumbnail",
    params: { bookId: "book-1" },
});
/** Bloom Library's go_home, as the bridge script's ParentProxy sends it. */
const goHome = JSON.stringify({
    kind: "request",
    id: "library-1",
    method: "showBookList",
});
const backButtonClicked = JSON.stringify({ messageType: "backButtonClicked" });
/** A message as the app's own pages send it. */
const wrapped = (message: string, bridgeToken: unknown = token) =>
    JSON.stringify({ bridgeToken, message });

afterEach(() => {
    vi.restoreAllMocks();
});

const libraryUrl = "https://alpha.bloomlibrary.org";
/** The WebView that a page at this URL is in on the phone. Other sites are tried in the app's WebView, where the
 * token counts. */
const webViewOf = (url: string | undefined): MessageSender =>
    url === libraryUrl ? "library" : "app";

function receive(
    data: string,
    url: string | undefined,
    sender: MessageSender = webViewOf(url),
    topPageUrl = `${webRoot}/index.html`
) {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const deliver = vi.fn();
    receiveMessage({ data, url }, sender, webRoot, token, topPageUrl, deliver);
    const logged = [...warn.mock.calls, ...log.mock.calls].flat().join("\n");
    return { deliver, logged };
}

test.each(["https://appassets.androidplatform.net", `${webRoot}/index.html`])(
    "the app's own page, from %s with the token, gets its thumbnail",
    (url) => {
        const { deliver } = receive(wrapped(getThumbnail), url);
        expect(deliver).toHaveBeenCalledWith(getThumbnail);
    }
);

describe("a get-thumbnail without the right token is dropped and logged, and the token is not logged", () => {
    test.each([
        ["https://appassets.androidplatform.net", "no token", getThumbnail],
        ["https://appassets.androidplatform.net", "a wrong token", wrapped(getThumbnail, "f" + token.slice(1))],
        ["https://appassets.androidplatform.net", "a token that is not a string", wrapped(getThumbnail, 42)],
        [`${webRoot}/index.html`, "no token", getThumbnail],
        ["https://alpha.bloomlibrary.org", "no token", getThumbnail],
        ["https://example.com", "the right token", wrapped(getThumbnail)],
    ])("from %s with %s", (url, _case, data) => {
        const { deliver, logged } = receive(data, url);
        expect(deliver).not.toHaveBeenCalled();
        expect(logged).toContain("Dropped a message");
        expect(logged).toContain(String(url));
        expect(logged).not.toContain(token);
    });
});

test("Bloom Library's go_home, which carries no token, goes to the bridge", () => {
    const { deliver } = receive(goHome, "https://alpha.bloomlibrary.org");
    expect(deliver).toHaveBeenCalledWith(goHome);
});

test("go_home with a wrong token from a page that is not Bloom Library is dropped", () => {
    const { deliver } = receive(wrapped(goHome, "x"), "https://appassets.androidplatform.net");
    expect(deliver).not.toHaveBeenCalled();
});

test("go_home from a page that is not Bloom Library is dropped", () => {
    const { deliver } = receive(goHome, "https://example.com");
    expect(deliver).not.toHaveBeenCalled();
});

// Bloom Player posts its messages to the book list, in whose frame it shows, not to the app.
test.each([
    ["the app's own page, with the token", wrapped(backButtonClicked), "https://appassets.androidplatform.net"],
    ["Bloom Library", backButtonClicked, "https://alpha.bloomlibrary.org"],
    ["another site", backButtonClicked, "https://example.com"],
])("a Bloom Player message from %s is dropped and logged", (_case, data, url) => {
    const { deliver, logged } = receive(data, url);
    expect(deliver).not.toHaveBeenCalled();
    expect(logged).toContain("Dropped a message");
});

describe("each WebView gives only its own access", () => {
    test("go_home from a Bloom Library page in the app's WebView is dropped", () => {
        const { deliver, logged } = receive(goHome, libraryUrl, "app");
        expect(deliver).not.toHaveBeenCalled();
        expect(logged).toContain("Dropped a message");
    });

    test.each(["https://appassets.androidplatform.net", `${webRoot}/index.html`])(
        "a message with the right token from %s in the library's WebView is dropped",
        (url) => {
            const { deliver, logged } = receive(wrapped(getThumbnail), url, "library");
            expect(deliver).not.toHaveBeenCalled();
            expect(logged).not.toContain(token);
        }
    );

    test("a request that Bloom Library may not make is dropped in the library's WebView", () => {
        const { deliver } = receive(getThumbnail, libraryUrl, "library");
        expect(deliver).not.toHaveBeenCalled();
    });
});

const bloomPlayerPage = `${webRoot}/bloom-player/bloomplayer.htm?url=x`;

describe("while Bloom Player's page is the top page, which a book's script could make it, where it can post with the token", () => {
    const consoleLog = JSON.stringify({
        kind: "event",
        method: "consoleLog",
        params: { logLevel: "log", message: "hi" },
    });
    const showBookList = JSON.stringify({
        kind: "request",
        id: "2",
        method: "showBookList",
    });

    test.each([
        ["consoleLog", consoleLog],
        ["showBookList", showBookList],
        ["getThumbnail", getThumbnail],
    ])("%s is dropped and logged", (_case, message) => {
        const { deliver, logged } = receive(wrapped(message), "https://appassets.androidplatform.net", "app", bloomPlayerPage);
        expect(deliver).not.toHaveBeenCalled();
        expect(logged).toContain("Dropped a message");
    });
});

test("a get-thumbnail from a book's own page, which a book's script sent the WebView to, is dropped", () => {
    const { deliver } = receive(
        wrapped(getThumbnail),
        "https://appassets.androidplatform.net",
        "app",
        "https://book.appassets.androidplatform.net/book.htm"
    );
    expect(deliver).not.toHaveBeenCalled();
});

test("an unreadable message inside the wrapper is logged without the token", () => {
    const { logged } = receive(wrapped("not json"), "https://appassets.androidplatform.net");
    expect(logged).toContain("not json");
    expect(logged).not.toContain(token);
});

describe("unwrap", () => {
    test("takes the message out of the wrapper", () => {
        expect(unwrap(wrapped(goHome), token)).toEqual({
            message: goHome,
            hasBridgeToken: true,
        });
    });

    test.each([goHome, "go_home", "", JSON.stringify({ bridgeToken: token, message: 1 })])(
        "%s is not wrapped with the token",
        (data) => {
            expect(unwrap(data, token).hasBridgeToken).toBe(false);
        }
    );
});
