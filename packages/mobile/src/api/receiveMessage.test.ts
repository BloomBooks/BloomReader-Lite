import { IBloomReaderLiteApi } from "@shared/api";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { receiveMessage, unwrap } from "./receiveMessage";

const webRoot = "file:///var/mobile/Containers/Data/Application/A/Library/Caches/www";
const token = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function fakeApi() {
    return {
        getThumbnail: vi.fn(),
        showBookList: vi.fn(),
    } as Partial<IBloomReaderLiteApi> as IBloomReaderLiteApi;
}

const getThumbnail = JSON.stringify({
    messageType: "get-thumbnail",
    id: "1",
    thumbPath: "file:///data/user/0/x/files/Books/secret.png",
});
const goHome = JSON.stringify({ messageType: "go_home" });
/** A message as the app's own pages send it. */
const wrapped = (message: string, bridgeToken: unknown = token) =>
    JSON.stringify({ bridgeToken, message });

afterEach(() => {
    vi.restoreAllMocks();
});

function receive(data: string, url: string | undefined) {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const api = fakeApi();
    receiveMessage({ data, url }, webRoot, token, api);
    const logged = [...warn.mock.calls, ...log.mock.calls].flat().join("\n");
    return { api, logged };
}

test.each(["null", `${webRoot}/index.html?visit=1`])(
    "the app's own page, from %s with the token, gets its thumbnail",
    (url) => {
        const { api } = receive(wrapped(getThumbnail), url);
        expect(api.getThumbnail).toHaveBeenCalledOnce();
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
        const { api, logged } = receive(data, url);
        expect(api.getThumbnail).not.toHaveBeenCalled();
        expect(logged).toContain("Dropped a message");
        expect(logged).toContain(String(url));
        expect(logged).not.toContain(token);
    });
});

test("Bloom Library's go_home, which carries no token, shows the book list", () => {
    const { api } = receive(goHome, "https://alpha.bloomlibrary.org");
    expect(api.showBookList).toHaveBeenCalledOnce();
});

test("go_home with a wrong token from a page that is not Bloom Library is dropped", () => {
    const { api } = receive(wrapped(goHome, "x"), "null");
    expect(api.showBookList).not.toHaveBeenCalled();
});

test("go_home from a page that is not Bloom Library is dropped", () => {
    const { api } = receive(goHome, "https://example.com");
    expect(api.showBookList).not.toHaveBeenCalled();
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
