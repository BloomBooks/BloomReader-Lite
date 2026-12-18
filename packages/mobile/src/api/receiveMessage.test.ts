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

function receive(data: string, url: string | undefined, platform: string) {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const api = fakeApi();
    receiveMessage({ data, url }, platform, webRoot, token, api);
    const logged = [...warn.mock.calls, ...log.mock.calls].flat().join("\n");
    return { api, logged };
}

test.each([
    ["android", "null"],
    ["ios", `${webRoot}/index.html?visit=1`],
])("on %s, the app's own page (%s) gets its thumbnail", (platform, url) => {
    const { api } = receive(wrapped(getThumbnail), url, platform);
    expect(api.getThumbnail).toHaveBeenCalledOnce();
});

describe("a get-thumbnail without the right token is dropped and logged, and the token is not logged", () => {
    test.each([
        ["android", "null", "no token", getThumbnail],
        ["android", "null", "a wrong token", wrapped(getThumbnail, "f" + token.slice(1))],
        ["android", "null", "a shorter token", wrapped(getThumbnail, token.slice(1))],
        ["android", "null", "a token that is not a string", wrapped(getThumbnail, 42)],
        ["ios", `${webRoot}/index.html`, "no token", getThumbnail],
        ["ios", `${webRoot}/index.html`, "a wrong token", wrapped(getThumbnail, "x")],
        ["android", "https://alpha.bloomlibrary.org", "no token", getThumbnail],
        ["android", "https://example.com", "no token", getThumbnail],
        ["android", "", "the right token", wrapped(getThumbnail)],
        ["android", undefined, "the right token", wrapped(getThumbnail)],
        ["ios", "https://alpha.bloomlibrary.org/app-hosted-v1/langs", "no token", getThumbnail],
        ["ios", "about:blank", "the right token", wrapped(getThumbnail)],
        // A book's page has the right sender URL on Android, but not the token.
        ["android", "null", "a book page", getThumbnail],
        ["ios", "file:///var/mobile/Containers/Data/Application/A/Library/Caches/currentbook/x.htm", "the right token", wrapped(getThumbnail)],
    ])("on %s, from %s with %s", (platform, url, _case, data) => {
        const { api, logged } = receive(data, url, platform);
        expect(api.getThumbnail).not.toHaveBeenCalled();
        expect(logged).toContain("Dropped a message");
        expect(logged).toContain(String(url));
        expect(logged).not.toContain(token);
    });
});

test("Bloom Library's go_home, which carries no token, shows the book list", () => {
    const { api } = receive(goHome, "https://alpha.bloomlibrary.org", "android");
    expect(api.showBookList).toHaveBeenCalledOnce();
});

test("go_home with a wrong token from a page that is not Bloom Library is dropped", () => {
    const { api } = receive(wrapped(goHome, "x"), "null", "android");
    expect(api.showBookList).not.toHaveBeenCalled();
});

test("go_home from a page that is not Bloom Library is dropped", () => {
    const { api } = receive(goHome, "https://example.com", "android");
    expect(api.showBookList).not.toHaveBeenCalled();
});

test("an unreadable message inside the wrapper is logged without the token", () => {
    const { logged } = receive(wrapped("not json"), "null", "android");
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

    test("an empty secret matches nothing", () => {
        expect(unwrap(wrapped(goHome, ""), "").hasBridgeToken).toBe(false);
    });
});
