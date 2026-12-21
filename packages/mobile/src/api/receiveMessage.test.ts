import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import {
    MessageSender,
    receiveBloomPlayerMessage,
    receiveMessage,
    unwrap,
} from "./receiveMessage";

const webRoot = "file:///var/mobile/Containers/Data/Application/A/Library/Caches/www";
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
    topPageUrl = `${webRoot}/index.html?visit=1`
) {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const receivers = { bridge: vi.fn(), bloomPlayer: vi.fn() };
    receiveMessage({ data, url }, sender, webRoot, token, topPageUrl, receivers);
    const logged = [...warn.mock.calls, ...log.mock.calls].flat().join("\n");
    return { receivers, logged };
}

test.each(["null", `${webRoot}/index.html?visit=1`])(
    "the app's own page, from %s with the token, gets its thumbnail",
    (url) => {
        const { receivers } = receive(wrapped(getThumbnail), url);
        expect(receivers.bridge).toHaveBeenCalledWith(getThumbnail);
    }
);

describe("a get-thumbnail without the right token is dropped and logged, and the token is not logged", () => {
    test.each([
        ["null", "no token", getThumbnail],
        ["null", "a wrong token", wrapped(getThumbnail, "f" + token.slice(1))],
        ["null", "a token that is not a string", wrapped(getThumbnail, 42)],
        [`${webRoot}/index.html`, "no token", getThumbnail],
        ["https://alpha.bloomlibrary.org", "no token", getThumbnail],
        ["https://example.com", "the right token", wrapped(getThumbnail)],
    ])("from %s with %s", (url, _case, data) => {
        const { receivers, logged } = receive(data, url);
        expect(receivers.bridge).not.toHaveBeenCalled();
        expect(logged).toContain("Dropped a message");
        expect(logged).toContain(String(url));
        expect(logged).not.toContain(token);
    });
});

test("Bloom Library's go_home, which carries no token, goes to the bridge", () => {
    const { receivers } = receive(goHome, "https://alpha.bloomlibrary.org");
    expect(receivers.bridge).toHaveBeenCalledWith(goHome);
});

test("go_home with a wrong token from a page that is not Bloom Library is dropped", () => {
    const { receivers } = receive(wrapped(goHome, "x"), "null");
    expect(receivers.bridge).not.toHaveBeenCalled();
});

test("go_home from a page that is not Bloom Library is dropped", () => {
    const { receivers } = receive(goHome, "https://example.com");
    expect(receivers.bridge).not.toHaveBeenCalled();
});

test("Bloom Player's message from the app's own page goes to the Bloom Player receiver", () => {
    const { receivers } = receive(wrapped(backButtonClicked), "null");
    expect(receivers.bloomPlayer).toHaveBeenCalledWith({
        messageType: "backButtonClicked",
    });
    expect(receivers.bridge).not.toHaveBeenCalled();
});

test.each([
    ["Bloom Library", "https://alpha.bloomlibrary.org"],
    ["another site", "https://example.com"],
])("a Bloom Player message from %s is dropped and logged", (_case, url) => {
    const { receivers, logged } = receive(backButtonClicked, url);
    expect(receivers.bloomPlayer).not.toHaveBeenCalled();
    expect(logged).toContain("Dropped a message");
});

describe("each WebView gives only its own access", () => {
    test("go_home from a Bloom Library page in the app's WebView is dropped", () => {
        const { receivers, logged } = receive(goHome, libraryUrl, "app");
        expect(receivers.bridge).not.toHaveBeenCalled();
        expect(logged).toContain("Dropped a message");
    });

    test.each(["null", `${webRoot}/index.html`])(
        "a message with the right token from %s in the library's WebView is dropped",
        (url) => {
            const { receivers, logged } = receive(wrapped(getThumbnail), url, "library");
            expect(receivers.bridge).not.toHaveBeenCalled();
            expect(logged).not.toContain(token);
        }
    );

    test("Bloom Player's message with the right token in the library's WebView is dropped", () => {
        const { receivers } = receive(wrapped(backButtonClicked), "null", "library");
        expect(receivers.bloomPlayer).not.toHaveBeenCalled();
    });

    test("a request that Bloom Library may not make is dropped in the library's WebView", () => {
        const { receivers } = receive(getThumbnail, libraryUrl, "library");
        expect(receivers.bridge).not.toHaveBeenCalled();
    });
});

const bloomPlayerPage = `${webRoot}/bloom-player/bloomplayer.htm?url=x`;

describe("while the WebView shows Bloom Player, where a book's script can post with the token", () => {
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
    const getBookCollection = JSON.stringify({
        kind: "request",
        id: "3",
        method: "getBookCollection",
    });

    test.each([
        ["consoleLog", consoleLog],
        ["showBookList", showBookList],
    ])("%s goes to the bridge", (_case, message) => {
        const { receivers } = receive(wrapped(message), "null", "app", bloomPlayerPage);
        expect(receivers.bridge).toHaveBeenCalledWith(message);
    });

    test.each([
        ["getThumbnail", getThumbnail],
        ["getBookCollection", getBookCollection],
    ])("%s is dropped and logged", (_case, message) => {
        const { receivers, logged } = receive(wrapped(message), "null", "app", bloomPlayerPage);
        expect(receivers.bridge).not.toHaveBeenCalled();
        expect(logged).toContain("Dropped a message");
    });

    test("Bloom Player's own message goes to the Bloom Player receiver", () => {
        const { receivers } = receive(wrapped(backButtonClicked), "null", "app", bloomPlayerPage);
        expect(receivers.bloomPlayer).toHaveBeenCalledWith({
            messageType: "backButtonClicked",
        });
    });
});

test("a get-thumbnail from a book's own page, which a book's script sent the WebView to, is dropped", () => {
    const { receivers } = receive(
        wrapped(getThumbnail),
        "null",
        "app",
        "file:///var/mobile/Containers/Data/Application/A/Library/Caches/currentbook/book.htm"
    );
    expect(receivers.bridge).not.toHaveBeenCalled();
});

test("an unreadable message inside the wrapper is logged without the token", () => {
    const { logged } = receive(wrapped("not json"), "null");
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

test.each([
    [{ messageType: "backButtonClicked" }, 1],
    [{ messageType: "logError", message: "x" }, 0],
    [{ messageType: "updateBookProgressReport" }, 0],
    ["just a string", 0],
])("Bloom Player's %j shows the book list %i times", (data, times) => {
    const showBookList = vi.fn();
    receiveBloomPlayerMessage(data, { showBookList, storePageData: () => {} });
    expect(showBookList).toHaveBeenCalledTimes(times);
});

test.each([
    [{ messageType: "storePageData", key: "p2.answer", value: "B" }, [["p2.answer", "B"]]],
    [{ messageType: "storePageData", value: "B" }, []],
    [{ messageType: "backButtonClicked" }, []],
])("Bloom Player's %j keeps %j", (data, kept) => {
    const storePageData = vi.fn();
    receiveBloomPlayerMessage(data, { showBookList: () => {}, storePageData });
    expect(storePageData.mock.calls).toEqual(kept);
});
