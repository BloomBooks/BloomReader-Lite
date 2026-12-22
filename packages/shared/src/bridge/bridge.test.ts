import vm from "node:vm";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { BookCollection } from "../models/BookCollection";
import { createClient } from "./client";
import { Handlers } from "./contract";
import { BridgeError } from "./envelope";
import { createServer, sendEvent } from "./server";
import { createInProcessTransportPair, Transport } from "./transport";
import { createWebViewPageTransport, webViewDeliveryScript } from "./webView";

const hostileTitle = 'Say "hi" \\ and \\" leave");injected=true;//\u2028';

function collectionWithTitle(title: string): BookCollection {
    return {
        books: [
            {
                id: "b1",
                title,
                allTitles: { en: title },
                features: ["talkingBook", "quiz"],
                hasThumbnail: true,
                modifiedAt: 1,
                tags: [],
            },
        ],
        shelves: [],
    };
}

function handlers(overrides: Partial<Handlers> = {}): Handlers {
    return {
        getBookCollection: async () => collectionWithTitle("A book"),
        getThumbnail: async () => ({ url: "data:image/png;base64,AAAA" }),
        openBook: async ({ bookId }) => ({ url: `file:///open/${bookId}` }),
        showBookList: async () => {},
        cancelDownloads: async () => {},
        listenToDownloads: async () => {},
        deleteBook: async () => {},
        deleteShelf: async () => {},
        setHandlesBack: async () => {},
        setDownloadStripShown: async () => {},
        getAppVersion: async () => ({ version: "1.0.0", features: [] }),
        openExternally: async () => {},
        takeArrivals: async () => [],
        openFileFromDevice: async () => ({ outcome: "none" }),
        startWifiReceive: async () => {},
        stopWifiReceive: async () => {},
        shareBook: async () => {},
        shareBundle: async () => ({ cancelled: false }),
        cancelShareBundle: async () => {},
        shareApp: async () => {},
        shareText: async () => {},
        emailErrorLog: async () => {},
        sendReadingStats: async () => ({ allSent: true }),
        getOldBloomFolder: async () => ({ exists: false, hasAccess: false, chosenInPicker: false }),
        requestOldBloomFolderPermission: async () => ({ granted: false }),
        getStartFolderRequest: async () => ({ request: "none" as const }),
        takeBookToReopen: async () => ({ bookId: null, shelfIds: [] }),
        importLostBooks: async () => ({ outcome: "cancelled" }),
        trackEvent: async () => {},
        updateReadingReport: async () => {},
        bookClosed: async () => {},
        getStatsId: async () => ({ statsId: null }),
        setStatsId: async () => {},
        checkLocationAnalytics: async () => {},
        // Reader and storage (BL-17544)
        setBookOrientation: async () => {},
        setNavBarShowing: async () => {},
        closeKeyboard: async () => {},
        getSdCardOffer: async () => ({ offer: false }),
        showBooksOnSdCard: async () => ({ offer: false }),
        ...overrides,
    };
}

/** A client and a server joined by an in-process transport. */
function connect(serverHandlers: Handlers = handlers(), timeoutMs = 1000) {
    const [frontend, backend] = createInProcessTransportPair();
    const server = createServer(backend, serverHandlers);
    const client = createClient(frontend, { timeoutMs });
    return { client, server, frontend, backend };
}

function quietWarnings() {
    return vi.spyOn(console, "warn").mockImplementation(() => {});
}

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe("a request", () => {
    test("gets the handler's result", async () => {
        const { client } = connect();
        await expect(
            client.methods.openBook({ bookId: "b1", shelfIds: [] })
        ).resolves.toEqual({ url: "file:///open/b1" });
    });

    test("to a method with no result resolves", async () => {
        const showBookList = vi.fn(async () => {});
        const { client } = connect(handlers({ showBookList }));
        await expect(client.methods.showBookList()).resolves.toBeUndefined();
        expect(showBookList).toHaveBeenCalledOnce();
    });

    test("whose handler throws gets an error with the handler's message", async () => {
        quietWarnings();
        const { client } = connect(
            handlers({
                openBook: async () => {
                    throw new Error("The book could not be unpacked.");
                },
            })
        );
        const call = client.methods.openBook({ bookId: "b1", shelfIds: [] });
        await expect(call).rejects.toBeInstanceOf(BridgeError);
        await expect(call).rejects.toMatchObject({
            code: "handler-error",
            message: "The book could not be unpacked.",
        });
    });

    test("whose handler throws at once, not in a promise, gets an error", async () => {
        quietWarnings();
        const { client } = connect(
            handlers({
                getBookCollection: () => {
                    throw new Error("boom");
                },
            })
        );
        await expect(client.methods.getBookCollection()).rejects.toMatchObject({
            code: "handler-error",
            message: "boom",
        });
    });

    test("whose params do not fit the contract gets an error, and the handler is not called", async () => {
        quietWarnings();
        const openBook = vi.fn(async () => ({ url: "x" }));
        const { client } = connect(handlers({ openBook }));
        await expect(
            client.methods.openBook({ bookId: 42, shelfIds: [] } as unknown as {
                bookId: string;
                shelfIds: string[];
            })
        ).rejects.toMatchObject({ code: "invalid-params" });
        expect(openBook).not.toHaveBeenCalled();
    });

    test("setStatsId gets the project and device trimmed, and refuses either blank", async () => {
        quietWarnings();
        const setStatsId = vi.fn(async () => {});
        const { client } = connect(handlers({ setStatsId }));
        await client.methods.setStatsId({ project: " Ghana ", device: "tab-7 " });
        expect(setStatsId.mock.calls).toEqual([[{ project: "Ghana", device: "tab-7" }]]);
        await expect(client.methods.setStatsId({ project: "Ghana", device: "  " })).rejects.toMatchObject({
            code: "invalid-params",
        });
        expect(setStatsId).toHaveBeenCalledOnce();
    });

    test("whose handler's result does not fit the contract gets an error", async () => {
        quietWarnings();
        const { client } = connect(
            handlers({
                getThumbnail: async () =>
                    ({ data: "AAAA" }) as unknown as { url: string },
            })
        );
        await expect(
            client.methods.getThumbnail({ bookId: "b1" })
        ).rejects.toMatchObject({ code: "invalid-result" });
    });

    test("for a method that the backend does not know gets an error", async () => {
        quietWarnings();
        const [frontend, backend] = createInProcessTransportPair();
        createServer(backend, handlers());
        const replies: string[] = [];
        frontend.onMessage((m) => replies.push(m));
        frontend.send(
            JSON.stringify({ kind: "request", id: "1", method: "formatDisk" })
        );
        await vi.waitFor(() => expect(replies).toHaveLength(1));
        expect(JSON.parse(replies[0])).toMatchObject({
            kind: "response",
            id: "1",
            error: { code: "unknown-method" },
        });
    });

    test("with no response times out", async () => {
        vi.useFakeTimers();
        // A backend that never answers.
        const [frontend] = createInProcessTransportPair();
        const client = createClient(frontend, { timeoutMs: 5000 });
        const call = client.methods.getBookCollection();
        const settled = vi.fn();
        call.catch(settled);
        await vi.advanceTimersByTimeAsync(4999);
        expect(settled).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        await expect(call).rejects.toMatchObject({ code: "timeout" });
    });

    test("for openBook waits longer than other methods", async () => {
        vi.useFakeTimers();
        const [frontend] = createInProcessTransportPair();
        const client = createClient(frontend, { timeoutMs: 5000 });
        const settled = vi.fn();
        const call = client.methods.openBook({ bookId: "big", shelfIds: [] });
        call.catch(settled);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(settled).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(5 * 60_000);
        await expect(call).rejects.toMatchObject({ code: "timeout" });
    });

    test("whose transport fails to send fails at once", async () => {
        const transport: Transport = {
            send: () => {
                throw new Error("No handler registered");
            },
            onMessage: () => () => {},
        };
        const client = createClient(transport, { timeoutMs: 60_000 });
        await expect(client.methods.getBookCollection()).rejects.toMatchObject({
            code: "transport",
            message: "No handler registered",
        });
    });

    test("each of two at once gets its own result", async () => {
        const { client } = connect();
        const [a, b] = await Promise.all([
            client.methods.openBook({ bookId: "a", shelfIds: [] }),
            client.methods.openBook({ bookId: "b", shelfIds: [] }),
        ]);
        expect(a.url).toBe("file:///open/a");
        expect(b.url).toBe("file:///open/b");
    });
});

describe("an invalid message is dropped and logged", () => {
    test.each([
        ["not JSON", "not json"],
        ["JSON that is not an envelope", JSON.stringify({ messageType: "go_home" })],
        ["a request without an id", JSON.stringify({ kind: "request", method: "showBookList" })],
    ])("by the server: %s", async (_case, message) => {
        const warn = quietWarnings();
        const showBookList = vi.fn(async () => {});
        const [frontend, backend] = createInProcessTransportPair();
        createServer(backend, handlers({ showBookList }));
        const replies: string[] = [];
        frontend.onMessage((m) => replies.push(m));
        frontend.send(message);
        await vi.waitFor(() => expect(warn).toHaveBeenCalled());
        expect(warn.mock.calls[0][0]).toContain("Dropped a message");
        expect(showBookList).not.toHaveBeenCalled();
        await Promise.resolve();
        expect(replies).toEqual([]);
    });

    test("by the client: an event that does not fit the contract", async () => {
        const warn = quietWarnings();
        const { client, backend } = connect();
        const listener = vi.fn();
        client.on("collectionChanged", listener);
        backend.send(
            JSON.stringify({ kind: "event", method: "collectionChanged", params: { books: "no" } })
        );
        await vi.waitFor(() => expect(warn).toHaveBeenCalled());
        expect(warn.mock.calls[0][0]).toContain("Dropped a collectionChanged event");
        expect(listener).not.toHaveBeenCalled();
    });

    test("by the client: a response that no request waits for", async () => {
        const warn = quietWarnings();
        const { backend } = connect();
        backend.send(
            JSON.stringify({ kind: "response", id: "nobody", method: "showBookList" })
        );
        await vi.waitFor(() => expect(warn).toHaveBeenCalled());
        expect(warn.mock.calls[0][0]).toContain("Dropped a response");
    });
});

describe("a name that is one of Object's own properties", () => {
    test.each(["constructor", "toString", "__proto__", "hasOwnProperty"])(
        "as an event to the server, %s, is dropped and logged, not thrown",
        async (name) => {
            const warn = quietWarnings();
            const [frontend, backend] = createInProcessTransportPair();
            createServer(backend, handlers());
            frontend.send(JSON.stringify({ kind: "event", method: name, params: {} }));
            await vi.waitFor(() => expect(warn).toHaveBeenCalled());
            expect(warn.mock.calls[0][0]).toContain("does not have");
        }
    );

    test.each(["constructor", "toString", "__proto__", "hasOwnProperty"])(
        "as an event to the client, %s, is dropped and logged, not thrown",
        async (name) => {
            const warn = quietWarnings();
            const { backend } = connect();
            backend.send(JSON.stringify({ kind: "event", method: name, params: {} }));
            await vi.waitFor(() => expect(warn).toHaveBeenCalled());
            expect(warn.mock.calls[0][0]).toContain("does not have");
        }
    );

    test("as a method gets unknown-method", async () => {
        quietWarnings();
        const [frontend, backend] = createInProcessTransportPair();
        createServer(backend, handlers());
        const replies: string[] = [];
        frontend.onMessage((m) => replies.push(m));
        frontend.send(JSON.stringify({ kind: "request", id: "1", method: "constructor" }));
        await vi.waitFor(() => expect(replies).toHaveLength(1));
        expect(JSON.parse(replies[0]).error.code).toBe("unknown-method");
    });
});

describe("a collection whose items have no tags", () => {
    test("reaches the frontend, with empty tags", async () => {
        const collection = collectionWithTitle("A book");
        const { tags: _bookTags, ...bookWithoutTags } = collection.books[0];
        const shelfWithoutTags = {
            id: "s",
            label: [{ en: "Shelf" }],
            name: "Shelf",
            color: "blue",
        };
        const { client } = connect(
            handlers({
                getBookCollection: async () =>
                    ({
                        books: [bookWithoutTags],
                        shelves: [shelfWithoutTags],
                    }) as unknown as BookCollection,
            })
        );
        const received = await client.methods.getBookCollection();
        expect(received.books[0].tags).toEqual([]);
        expect(received.shelves[0].tags).toEqual([]);
    });
});

describe("a book title with quotes and backslashes", () => {
    test("survives a request's round trip", async () => {
        const { client } = connect(
            handlers({
                getBookCollection: async () => collectionWithTitle(hostileTitle),
            })
        );
        const collection = await client.methods.getBookCollection();
        expect(collection.books[0].title).toBe(hostileTitle);
        expect(collection.books[0].allTitles.en).toBe(hostileTitle);
    });

    test("survives an event from the backend", async () => {
        const { client, backend } = connect();
        const listener = vi.fn();
        client.on("collectionChanged", listener);
        sendEvent(backend, "collectionChanged", collectionWithTitle(hostileTitle));
        await vi.waitFor(() => expect(listener).toHaveBeenCalledOnce());
        expect(listener.mock.calls[0][0].books[0].title).toBe(hostileTitle);
    });

    test("survives the WebView's delivery script whole, and runs nothing", async () => {
        // The page's side, with the window that the delivery script runs in.
        const window = {
            location: { protocol: "file:" },
            postMessage: vi.fn(),
            bloomReader: undefined as { receive(m: string): void } | undefined,
        };
        const client = createClient(createWebViewPageTransport(window));
        const listener = vi.fn();
        client.on("collectionChanged", listener);
        const message = JSON.stringify({
            kind: "event",
            method: "collectionChanged",
            params: collectionWithTitle(hostileTitle),
        });
        const context = { window, injected: false };
        vm.runInNewContext(webViewDeliveryScript(message), context);
        expect(context.injected).toBe(false);
        expect(listener).toHaveBeenCalledOnce();
        expect(listener.mock.calls[0][0].books[0].title).toBe(hostileTitle);
    });
});

describe("the WebView's delivery script", () => {
    test.each(["https:", "http:", "about:", "data:"])(
        "delivers nothing to a page whose protocol is %s",
        (protocol) => {
            const receive = vi.fn();
            vm.runInNewContext(webViewDeliveryScript("{}"), {
                window: { location: { protocol }, bloomReader: { receive } },
            });
            expect(receive).not.toHaveBeenCalled();
        }
    );

    test("the page's transport sends through window.postMessage", () => {
        const window = { postMessage: vi.fn() };
        createWebViewPageTransport(window).send("hello");
        expect(window.postMessage).toHaveBeenCalledWith("hello");
    });
});

describe("the page's transport in a React Native WebView", () => {
    test("sends with the bridge script's function, takes it off the window, and leaves window.postMessage alone", () => {
        const window = {
            ReactNativeWebView: {},
            postMessage: vi.fn(),
            bloomReaderPostToNative: vi.fn() as ((m: string) => void) | undefined,
        };
        const post = window.bloomReaderPostToNative;
        createWebViewPageTransport(window).send("hello");
        expect(post).toHaveBeenCalledWith("hello");
        expect(window.postMessage).not.toHaveBeenCalled();
        expect("bloomReaderPostToNative" in window).toBe(false);
    });

    test("keeps its messages until a late bridge script gives it the function, then sends them with it", () => {
        const window = {
            ReactNativeWebView: {},
            postMessage: vi.fn(),
            bloomReaderPostToNative: undefined as ((m: string) => void) | undefined,
            bloomReader: undefined as { receive(m: string): void; bridgeReady?(): void } | undefined,
        };
        const transport = createWebViewPageTransport(window);
        transport.send("one");
        transport.send("two");
        const post = vi.fn();
        window.bloomReaderPostToNative = post;
        window.bloomReader?.bridgeReady?.();
        transport.send("three");
        expect(post.mock.calls).toEqual([["one"], ["two"], ["three"]]);
        expect(window.postMessage).not.toHaveBeenCalled();
        expect(window.bloomReaderPostToNative).toBeUndefined();
    });
});

describe("events", () => {
    test("from the frontend reach the server's handler", async () => {
        const [frontend, backend] = createInProcessTransportPair();
        const consoleLog = vi.fn();
        createServer(backend, handlers(), { consoleLog });
        // As the bridge script in the native host sends it.
        frontend.send(
            JSON.stringify({ kind: "event", method: "consoleLog", params: { logLevel: "warn", message: "hi" } })
        );
        await vi.waitFor(() => expect(consoleLog).toHaveBeenCalledOnce());
        expect(consoleLog).toHaveBeenCalledWith({ logLevel: "warn", message: "hi" });
    });

    test("stop reaching a listener that has unsubscribed", async () => {
        const { client, backend } = connect();
        const listener = vi.fn();
        const stop = client.on("collectionChanged", listener);
        stop();
        sendEvent(backend, "collectionChanged", collectionWithTitle("x"));
        await Promise.resolve();
        await Promise.resolve();
        expect(listener).not.toHaveBeenCalled();
    });
});

describe("the in-process transport", () => {
    test("delivers later, not during send", async () => {
        const [a, b] = createInProcessTransportPair();
        const received: string[] = [];
        b.onMessage((m) => received.push(m));
        a.send("one");
        expect(received).toEqual([]);
        await Promise.resolve();
        expect(received).toEqual(["one"]);
    });

    test("does not deliver a message back to its sender", async () => {
        const [a, b] = createInProcessTransportPair();
        const toA: string[] = [];
        a.onMessage((m) => toA.push(m));
        b.onMessage(() => {});
        a.send("one");
        await Promise.resolve();
        expect(toA).toEqual([]);
    });
});
