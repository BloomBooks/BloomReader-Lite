import { IBloomReaderLiteApi } from "@shared/api";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { receiveMessage } from "./receiveMessage";

const webRoot = "file:///var/mobile/Containers/Data/Application/A/Library/Caches/www";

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

afterEach(() => {
    vi.restoreAllMocks();
});

test.each([
    ["android", "file://"],
    ["ios", `${webRoot}/index.html?visit=1`],
])("on %s, the app's own page (%s) gets its thumbnail", (platform, url) => {
    const api = fakeApi();
    receiveMessage({ data: getThumbnail, url }, platform, webRoot, api);
    expect(api.getThumbnail).toHaveBeenCalledOnce();
});

test.each([
    ["android", "https://alpha.bloomlibrary.org"],
    ["android", "https://example.com"],
    ["android", "null"],
    ["android", ""],
    ["android", undefined],
    ["ios", "https://alpha.bloomlibrary.org/app-hosted-v1/langs"],
    ["ios", "about:blank"],
    ["ios", "file:///var/mobile/Containers/Data/Application/A/Documents/Books/x/book.htm"],
])("on %s, a get-thumbnail from %s is dropped and logged", (platform, url) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const api = fakeApi();
    receiveMessage({ data: getThumbnail, url }, platform, webRoot, api);
    expect(api.getThumbnail).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("Dropped a message"));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(String(url)));
});

test("Bloom Library's go_home shows the book list", () => {
    const api = fakeApi();
    receiveMessage(
        { data: goHome, url: "https://alpha.bloomlibrary.org" },
        "android",
        webRoot,
        api
    );
    expect(api.showBookList).toHaveBeenCalledOnce();
});

test("go_home from a page that is not Bloom Library is dropped", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const api = fakeApi();
    receiveMessage(
        { data: goHome, url: "https://example.com" },
        "android",
        webRoot,
        api
    );
    expect(api.showBookList).not.toHaveBeenCalled();
});
