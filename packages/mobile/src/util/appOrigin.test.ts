import { expect, test } from "vite-plus/test";
import { appPages } from "./appOrigin";

const webRootFolder = "file:///data/user/0/org.sil.bloom.reader.preview/cache/www";
const openBookFolder = "file:///data/user/0/org.sil.bloom.reader.preview/cache/currentbook";

test("on Android the app's pages come from the app origin, and need no file access", () => {
    const pages = appPages("https://appassets.androidplatform.net", webRootFolder);
    expect(pages.servedByOrigin).toBe(true);
    expect(pages.webRoot).toBe("https://appassets.androidplatform.net/www");
});

test("on Android the open book comes from an origin of its own", () => {
    const pages = appPages("https://appassets.androidplatform.net", webRootFolder);
    expect(pages.openBookFileUrl(openBookFolder, "The Moon & the Cap.htm")).toBe(
        "https://book.appassets.androidplatform.net/The%20Moon%20%26%20the%20Cap.htm"
    );
});

test("on Android a thumbnail comes from the app origin, its name encoded once, with when the book changed, so that a new version's replaces the one in the page's cache", () => {
    const pages = appPages("https://appassets.androidplatform.net", webRootFolder);
    expect(pages.thumbnailUrl("file:///data/user/0/x/files/thumbs/The%20Moon%20%23%201.png", 1693406201.5)).toBe(
        "https://appassets.androidplatform.net/thumbs/The%20Moon%20%23%201.png?v=1693406201.5"
    );
    expect(pages.thumbnailUrl("file:///data/user/0/x/files/thumbs/Ñandú.png", 2)).toBe(
        "https://appassets.androidplatform.net/thumbs/%C3%91and%C3%BA.png?v=2"
    );
});

test("without the app origin the pages and the book are file:// URLs, and thumbnails go as data: URLs", () => {
    const pages = appPages(undefined, webRootFolder);
    expect(pages.servedByOrigin).toBe(false);
    expect(pages.webRoot).toBe(webRootFolder);
    expect(pages.openBookFileUrl(openBookFolder, "The Moon.htm")).toBe(`${openBookFolder}/The%20Moon.htm`);
    expect(pages.thumbnailUrl("file:///x/thumbs/a.png", 1)).toBeUndefined();
});

test("an origin other than the one the app's scripts expect stops the app", () => {
    expect(() => appPages("https://example.org", webRootFolder)).toThrow();
});
