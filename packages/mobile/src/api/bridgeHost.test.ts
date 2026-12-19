import vm from "node:vm";
import { createClient } from "@shared/bridge/client";
import { createServer, sendEvent } from "@shared/bridge/server";
import { createWebViewPageTransport } from "@shared/bridge/webView";
import type { StoredCollection } from "@shared/books/storedCollection";
import { afterEach, expect, test, vi } from "vite-plus/test";

const { thumbnails, deleteBookOrShelf } = vi.hoisted(() => ({
    thumbnails: new Map<string, string>(),
    deleteBookOrShelf: vi.fn(async (_book: unknown) => {}),
}));

vi.mock("../models/BookCollection", () => ({ deleteBookOrShelf }));
vi.mock("../storage/BookStorage", () => ({
    thumbnailUrl: async (path: string) => thumbnails.get(path),
    safeOpenBookForReading: async (path: string) =>
        `file:///cache/open/${path.replace(/\.bloompub$/, "")}`,
}));
vi.mock("../util/FileUtil", () => ({
    findHtmFile: () => "The Moon & the Cap.htm",
}));

const { bridgeHandlers } = await import("./api");
const { bookIdFor } = await import("./bookIds");
const { createWebViewHostTransport } = await import("./webViewHostTransport");

const storedCollection = {
    books: [
        {
            filepath: "file:///books/a.bloompub",
            title: 'A "quoted" \\ title',
            allTitles: {},
            features: [],
            thumbPath: "file:///thumbs/a.png",
            modifiedAt: 1,
            tags: [],
        },
        {
            filepath: "file:///books/no-thumbnail.bloompub",
            title: "No thumbnail",
            allTitles: {},
            features: [],
            modifiedAt: 1,
            tags: [],
        },
    ],
    shelves: [],
};
const bookA = bookIdFor("file:///books/a.bloompub");
const bookWithoutThumbnail = bookIdFor("file:///books/no-thumbnail.bloompub");
const collection = {
    books: [
        {
            id: bookA,
            title: 'A "quoted" \\ title',
            allTitles: {},
            features: [],
            hasThumbnail: true,
            modifiedAt: 1,
            tags: [],
        },
        {
            id: bookWithoutThumbnail,
            title: "No thumbnail",
            allTitles: {},
            features: [],
            hasThumbnail: false,
            modifiedAt: 1,
            tags: [],
        },
    ],
    shelves: [],
};

afterEach(() => {
    vi.restoreAllMocks();
    thumbnails.clear();
});

/**
 * The native host and a page in a fake WebView, joined as in the app: the page posts through window.postMessage, and
 * the host injects scripts that run in the page.
 */
function hostAndPage(
    showBookList = vi.fn(),
    getCollection = (): StoredCollection => storedCollection,
    bookOpened = vi.fn()
) {
    const window = {
        location: { protocol: "file:" },
        postMessage: (message: string) => hostTransport.deliver(message),
        bloomReader: undefined as { receive(m: string): void } | undefined,
    };
    const webView = {
        injectJavaScript: (script: string) =>
            vm.runInNewContext(script, { window }),
    };
    const hostTransport = createWebViewHostTransport();
    hostTransport.setWebView(webView);
    createServer(
        hostTransport,
        bridgeHandlers(getCollection, {
            showBookList,
            getDownloads: vi.fn(),
            cancelDownloads: vi.fn(),
            showToast: vi.fn(),
            setSelecting: vi.fn(),
            bookOpened,
        })
    );
    const client = createClient(createWebViewPageTransport(window), {
        timeoutMs: 1000,
    });
    return { client, hostTransport, showBookList };
}

test("the page gets the collection, title and all, with ids in place of paths", async () => {
    const { client } = hostAndPage();
    await expect(client.methods.getBookCollection()).resolves.toEqual(
        collection
    );
});

test("each request gets the collection as it is when the request arrives", async () => {
    let current: StoredCollection = { books: [], shelves: [] };
    const { client } = hostAndPage(vi.fn(), () => current);
    await expect(client.methods.getBookCollection()).resolves.toEqual({
        books: [],
        shelves: [],
    });
    current = storedCollection;
    await expect(client.methods.getBookCollection()).resolves.toEqual(
        collection
    );
});

test("openBook gives the URL of the book's HTML file, encoded", async () => {
    const { client } = hostAndPage();
    await expect(
        client.methods.openBook({ bookId: bookA })
    ).resolves.toEqual({
        url: "file:///cache/open/file:///books/a/The%20Moon%20%26%20the%20Cap.htm",
    });
});

test("openBook says which book Bloom Player shows next, once the book is unpacked", async () => {
    const bookOpened = vi.fn();
    const { client } = hostAndPage(vi.fn(), undefined, bookOpened);
    await client.methods.openBook({ bookId: bookA });
    expect(bookOpened.mock.calls).toEqual([["file:///books/a.bloompub"]]);
});

test("openBook with an id that the page was never given gets an error", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { client } = hostAndPage();
    await expect(
        client.methods.openBook({ bookId: "file:///books/a.bloompub" })
    ).rejects.toMatchObject({ code: "handler-error" });
});

test("a book without a thumbnail gets an error, not a hung request", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { client } = hostAndPage();
    await expect(
        client.methods.getThumbnail({ bookId: bookWithoutThumbnail })
    ).rejects.toMatchObject({
        code: "handler-error",
        message: "The book has no thumbnail.",
    });
});

test("a book's thumbnail reaches the page", async () => {
    thumbnails.set("file:///thumbs/a.png", "data:image/png;base64,AAAA");
    const { client } = hostAndPage();
    await expect(
        client.methods.getThumbnail({ bookId: bookA })
    ).resolves.toEqual({ url: "data:image/png;base64,AAAA" });
});

test("showBookList calls the host's showBookList", async () => {
    const { client, showBookList } = hostAndPage();
    await client.methods.showBookList();
    expect(showBookList).toHaveBeenCalledOnce();
});

test("deleteBook deletes the stored book that the id names", async () => {
    deleteBookOrShelf.mockClear();
    const { client } = hostAndPage();
    await client.methods.deleteBook({ bookId: bookA });
    expect(deleteBookOrShelf).toHaveBeenCalledExactlyOnceWith(
        storedCollection.books[0]
    );
});

test("deleteBook with an id that the page was never given gets an error and deletes nothing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    deleteBookOrShelf.mockClear();
    const { client } = hostAndPage();
    await expect(
        client.methods.deleteBook({ bookId: "file:///books/a.bloompub" })
    ).rejects.toMatchObject({ code: "handler-error" });
    expect(deleteBookOrShelf).not.toHaveBeenCalled();
});

test("collectionChanged reaches the page", async () => {
    const { client, hostTransport } = hostAndPage();
    const listener = vi.fn();
    client.on("collectionChanged", listener);
    sendEvent(hostTransport, "collectionChanged", collection);
    expect(listener).toHaveBeenCalledWith(collection);
});

test("a message to a WebView that is not ready is logged, not thrown", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const transport = createWebViewHostTransport();
    transport.send("{}");
    expect(warn.mock.calls[0][0]).toContain("not ready");
});
