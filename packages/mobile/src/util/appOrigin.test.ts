import { expect, test } from "vite-plus/test";
import { appPages } from "./appOrigin";

const platforms = [
    ["Android", "https://appassets.androidplatform.net", "https://book.appassets.androidplatform.net"],
    ["iOS", "bloomreader://app", "bloomreader://book"],
] as const;

test.each(platforms)("on %s the app's pages come from the app origin, and the open book from its own", (_os, app, book) => {
    const pages = appPages(app);
    expect(pages.webRoot).toBe(`${app}/www`);
    expect(pages.openBookUrl({ folderName: "7", htmlFile: "The Moon & the Cap.htm" })).toBe(`${book}/7/The%20Moon%20%26%20the%20Cap.htm`);
});

test.each(platforms)("on %s a thumbnail comes from the app origin, its name encoded once, with when the book changed, so that a new version's replaces the one in the page's cache", (_os, app) => {
    const pages = appPages(app);
    expect(pages.thumbnailUrl("file:///data/user/0/x/files/thumbs/The%20Moon%20%23%201.png", 1693406201.5)).toBe(
        `${app}/thumbs/The%20Moon%20%23%201.png?v=1693406201.5`
    );
    expect(pages.thumbnailUrl("file:///data/user/0/x/files/thumbs/Ñandú.png", 2)).toBe(
        `${app}/thumbs/%C3%91and%C3%BA.png?v=2`
    );
});

test("an origin other than the one the app's scripts expect stops the app", () => {
    expect(() => appPages("https://example.org")).toThrow();
});
