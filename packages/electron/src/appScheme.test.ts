import path from "node:path";
import { describe, expect, test } from "vite-plus/test";
import { APP_ORIGIN, BOOK_ORIGIN, createSchemeHandler, fileFor, mayNavigate, mayRequest } from "./appScheme";

const folders = {
    web: path.resolve("/app/web"),
    libraryBar: path.resolve("/app/library-bar"),
    fonts: path.resolve("/app/fonts"),
    thumbnails: path.resolve("/data/Thumbnails"),
    openBooks: path.resolve("/data/OpenBooks"),
};
const openBook = { extract: async () => {} };
const file = (url: string) => fileFor(new URL(url), folders);

test.each([
    ["bloomreader://app/index.html", folders.web, "index.html"],
    ["bloomreader://app/bloom-player/bloomplayer.htm?url=x", folders.web, "bloom-player/bloomplayer.htm"],
    ["bloomreader://app/thumbs/0a1b.jpg?123", folders.thumbnails, "0a1b.jpg"],
    ["bloomreader://app/library-bar/bar.js", folders.libraryBar, "bar.js"],
    ["bloomreader://book/3/The%20Moon%20%23%20%25.htm", folders.openBooks, "3/The Moon # %.htm"],
    ["bloomreader://book/3/audio/%E1%80%80.mp3", folders.openBooks, "3/audio/က.mp3"],
])("%s is a file of the app", (url, folder, relativePath) => {
    expect(file(url)).toBe(path.join(folder, relativePath));
});

test.each([
    // As Bloom writes it in a book's styles, and as Bloom Player and older books ask.
    ["bloomreader://book/3/host/fonts/Andika-Bold.woff2", "Andika-Bold.woff2"],
    ["bloomreader://app/bloom-player/host/fonts/Andika%20New%20Basic%20Bold%20Italic", "Andika-BoldItalic.woff2"],
    ["bloomreader://app/bloom-player/host/fonts/Andika", "Andika-Regular.woff2"],
    ["bloomreader://app/bloom-player/host/fonts/ABeeZee-Italic.woff2", "ABeeZee-Italic.woff2"],
])("%s is a font that the app has", (url, font) => {
    expect(file(url)).toBe(path.join(folders.fonts, font));
});

test.each([
    "bloomreader://app/..%2F..%2Fsecret.txt",
    "bloomreader://app/thumbs/..%5C..%5Csecret.txt",
    // A page or an SVG in a book's thumbnail's place would run as one of the app's own.
    "bloomreader://app/thumbs/0a1b.html",
    "bloomreader://app/thumbs/0a1b.svg",
    "bloomreader://book/..%2Fbloomreader-errors.log",
    "bloomreader://book/C:%2FWindows%2Fwin.ini",
    "bloomreader://book/3/host/fonts/Comic%20Sans",
    "bloomreader://book/3/host/fonts/constructor",
    "bloomreader://book/%E0%A4%A",
    "bloomreader://elsewhere/index.html",
])("%s is refused", async (url) => {
    expect(file(url)).toBeUndefined();
    expect((await createSchemeHandler(folders, openBook)({ url } as Request)).status).toBe(403);
});

test("only the app's pages may read the open book from a script", async () => {
    const handle = createSchemeHandler(folders, openBook);
    const allowed = async (url: string) => (await handle(new Request(url))).headers.get("Access-Control-Allow-Origin");
    expect(await allowed("bloomreader://book/3/none.htm")).toBe("bloomreader://app");
    expect(await allowed("bloomreader://app/none.htm")).toBeNull();
});

test("a page that shows a book's HTML runs script files of the app and the book, and none in the HTML, however its URL is spelled", async () => {
    const handle = createSchemeHandler(folders, openBook);
    const policy = async (url: string) => (await handle(new Request(url))).headers.get("Content-Security-Policy");
    for (const path of ["bloom-player/bloomplayer.htm", "Bloom-Player/bloomplayer.htm", "x%2F..%2Fbloom-player/bloomplayer.htm"])
        expect(await policy(`bloomreader://app/${path}`)).toBe("script-src 'self' blob: bloomreader://book");
    // The book list's page has scripts in its HTML, and an activity in a frame of its own runs its scripts.
    expect(await policy("bloomreader://app/index.html")).toBeNull();
    expect(await policy("bloomreader://book/3/activities/index.html")).toBeNull();
});

describe("mayRequest", () => {
    const byApp = { forPage: false, origin: APP_ORIGIN };
    test.each(["bloomreader://book/1/a.png", "data:image/png;base64,A", "blob:bloomreader://app/1", "about:blank"])(
        "%s is allowed",
        (url) => expect(mayRequest(url, byApp)).toBe(true)
    );
    test("a file of the app's origin is only for the app's own pages, and a file of the book is for all", () => {
        const [appFile, bookFile] = ["bloomreader://app/index.html", "bloomreader://book/1/a.png"];
        for (const origin of [BOOK_ORIGIN, "null", undefined]) {
            expect(mayRequest(appFile, { forPage: false, origin })).toBe(false);
            expect(mayRequest(bookFile, { forPage: false, origin })).toBe(true);
        }
        expect(mayRequest(appFile, byApp)).toBe(true);
        // The window's first page has no origin before it, and mayNavigate judges what a frame shows.
        expect(mayRequest(appFile, { forPage: true, origin: "null" })).toBe(true);
    });
    test.each(["https://example.org/track.gif", "http://localhost/", "file:///C:/Windows/win.ini", "wss://example.org/"])(
        "%s is refused, because a book gets nothing from the network or the disk",
        (url) => expect(mayRequest(url, byApp)).toBe(false)
    );
});

test("only the app's pages show another of them in a frame, and nothing takes the window off the book list", () => {
    const [appPage, bookPage] = ["bloomreader://app/bloom-player/bloomplayer.htm", "bloomreader://book/1/activity.htm"];
    const inFrame = (url: string, askedByApp: boolean) => mayNavigate(url, { isMainFrame: false, askedByApp });
    expect([inFrame(appPage, true), inFrame(bookPage, true), inFrame(bookPage, false)]).toEqual([true, true, true]);
    expect([inFrame(appPage, false), inFrame("https://example.org/", true)]).toEqual([false, false]);
    for (const url of [appPage, bookPage]) expect(mayNavigate(url, { isMainFrame: true, askedByApp: true })).toBe(false);
});
