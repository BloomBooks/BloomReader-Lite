import vm from "node:vm";
import { createClient } from "@shared/bridge/client";
import { createServer, sendEvent } from "@shared/bridge/server";
import { createWebViewPageTransport } from "@shared/bridge/webView";
import { afterEach, expect, test, vi } from "vite-plus/test";

const { thumbnails } = vi.hoisted(() => ({
    thumbnails: new Map<string, { data: string; format: string }>(),
}));

vi.mock("../storage/BookStorage", () => ({
    getThumbnail: async (path: string) => thumbnails.get(path),
    safeOpenBookForReading: async (path: string) =>
        `file:///cache/open/${path.replace(/\.bloompub$/, "")}`,
}));
vi.mock("../util/FileUtil", () => ({
    findHtmFile: () => "The Moon & the Cap.htm",
}));

const { bridgeHandlers } = await import("./api");
const { createWebViewHostTransport } = await import("./webViewHostTransport");

const collection = {
    books: [
        {
            filepath: "file:///books/a.bloompub",
            title: 'A "quoted" \\ title',
            allTitles: {},
            features: [],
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
function hostAndPage(showBookList = vi.fn(), getCollection = () => collection) {
    const window = {
        location: { protocol: "file:" },
        postMessage: (message: string) => hostTransport.deliver(message),
        bloomReaderLite: undefined as { receive(m: string): void } | undefined,
    };
    const webView = {
        injectJavaScript: (script: string) =>
            vm.runInNewContext(script, { window }),
    };
    const hostTransport = createWebViewHostTransport();
    hostTransport.setWebView(webView);
    createServer(hostTransport, bridgeHandlers(getCollection, showBookList));
    const client = createClient(createWebViewPageTransport(window), {
        timeoutMs: 1000,
    });
    return { client, hostTransport, showBookList };
}

test("the page gets the collection, title and all", async () => {
    const { client } = hostAndPage();
    await expect(client.methods.getBookCollection()).resolves.toEqual(
        collection
    );
});

test("each request gets the collection as it is when the request arrives", async () => {
    let current: typeof collection = { books: [], shelves: [] };
    const { client } = hostAndPage(vi.fn(), () => current);
    await expect(client.methods.getBookCollection()).resolves.toEqual({
        books: [],
        shelves: [],
    });
    current = collection;
    await expect(client.methods.getBookCollection()).resolves.toEqual(
        collection
    );
});

test("openBook gives the URL of the book's HTML file, encoded", async () => {
    const { client } = hostAndPage();
    await expect(
        client.methods.openBook({ bookPath: "a.bloompub" })
    ).resolves.toEqual({
        url: "file:///cache/open/a/The%20Moon%20%26%20the%20Cap.htm",
    });
});

test("a book without a thumbnail gets an error, not a hung request", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { client } = hostAndPage();
    await expect(
        client.methods.getThumbnail({ thumbPath: "missing.png" })
    ).rejects.toMatchObject({
        code: "handler-error",
        message: "The book has no thumbnail.",
    });
});

test("a book's thumbnail reaches the page", async () => {
    thumbnails.set("t.png", { data: "AAAA", format: "png" });
    const { client } = hostAndPage();
    await expect(
        client.methods.getThumbnail({ thumbPath: "t.png" })
    ).resolves.toEqual({ data: "AAAA", format: "png" });
});

test("showBookList calls the host's showBookList", async () => {
    const { client, showBookList } = hostAndPage();
    await client.methods.showBookList();
    expect(showBookList).toHaveBeenCalledOnce();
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
