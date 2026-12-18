import vm from "node:vm";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { BookCollection } from "../models/BookCollection";
import { receiveBloomPlayerMessage } from "./bloomPlayerMessages";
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
                filepath: "/books/a.bloompub",
                title,
                allTitles: { en: title },
                features: ["talkingBook", "quiz"],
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
        getThumbnail: async () => ({ data: "AAAA", format: "png" }),
        openBook: async ({ bookPath }) => ({ url: `file:///open/${bookPath}` }),
        deleteBook: async () => {},
        showBookList: async () => {},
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
            client.methods.openBook({ bookPath: "a.bloompub" })
        ).resolves.toEqual({ url: "file:///open/a.bloompub" });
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
                deleteBook: async () => {
                    throw new Error("Deleting a book is not implemented yet.");
                },
            })
        );
        const call = client.methods.deleteBook({ bookPath: "a.bloompub" });
        await expect(call).rejects.toBeInstanceOf(BridgeError);
        await expect(call).rejects.toMatchObject({
            code: "handler-error",
            message: "Deleting a book is not implemented yet.",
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
            client.methods.openBook({ bookPath: 42 } as unknown as {
                bookPath: string;
            })
        ).rejects.toMatchObject({ code: "invalid-params" });
        expect(openBook).not.toHaveBeenCalled();
    });

    test("whose handler's result does not fit the contract gets an error", async () => {
        quietWarnings();
        const { client } = connect(
            handlers({
                getThumbnail: async () =>
                    ({ data: "AAAA" }) as unknown as { data: string; format: string },
            })
        );
        await expect(
            client.methods.getThumbnail({ thumbPath: "t.png" })
        ).rejects.toMatchObject({ code: "invalid-result" });
    });

    test("for a method that the backend does not know gets an error", async () => {
        quietWarnings();
        const [frontend, backend] = createInProcessTransportPair();
        createServer(backend, handlers());
        const replies: string[] = [];
        frontend.onMessage((m) => replies.push(m));
        frontend.send(
            JSON.stringify({ v: 1, kind: "request", id: "1", method: "formatDisk" })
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
        const call = client.methods.openBook({ bookPath: "big.bloompub" });
        call.catch(settled);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(settled).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(5 * 60_000);
        await expect(call).rejects.toMatchObject({ code: "timeout" });
    });

    test("whose transport fails to send fails at once", async () => {
        const transport: Transport = {
            send: () => Promise.reject(new Error("No handler registered")),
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
            client.methods.openBook({ bookPath: "a" }),
            client.methods.openBook({ bookPath: "b" }),
        ]);
        expect(a.url).toBe("file:///open/a");
        expect(b.url).toBe("file:///open/b");
    });
});

describe("an invalid message is dropped and logged", () => {
    test.each([
        ["not JSON", "not json"],
        ["JSON that is not an envelope", JSON.stringify({ messageType: "go_home" })],
        ["another version", JSON.stringify({ v: 2, kind: "request", id: "1", method: "showBookList" })],
        ["a request without an id", JSON.stringify({ v: 1, kind: "request", method: "showBookList" })],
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
            JSON.stringify({ v: 1, kind: "event", method: "collectionChanged", params: { books: "no" } })
        );
        await vi.waitFor(() => expect(warn).toHaveBeenCalled());
        expect(warn.mock.calls[0][0]).toContain("Dropped a collectionChanged event");
        expect(listener).not.toHaveBeenCalled();
    });

    test("by the client: a response that no request waits for", async () => {
        const warn = quietWarnings();
        const { backend } = connect();
        backend.send(
            JSON.stringify({ v: 1, kind: "response", id: "nobody", method: "showBookList" })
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
            frontend.send(JSON.stringify({ v: 1, kind: "event", method: name, params: {} }));
            await vi.waitFor(() => expect(warn).toHaveBeenCalled());
            expect(warn.mock.calls[0][0]).toContain("does not have");
        }
    );

    test.each(["constructor", "toString", "__proto__", "hasOwnProperty"])(
        "as an event to the client, %s, is dropped and logged, not thrown",
        async (name) => {
            const warn = quietWarnings();
            const { backend } = connect();
            backend.send(JSON.stringify({ v: 1, kind: "event", method: name, params: {} }));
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
        frontend.send(JSON.stringify({ v: 1, kind: "request", id: "1", method: "constructor" }));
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
            color: "blue",
            filepath: "/books/s.bloomshelf",
            modifiedAt: 1,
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
            bloomReaderLite: undefined as { receive(m: string): void } | undefined,
        };
        const client = createClient(createWebViewPageTransport(window));
        const listener = vi.fn();
        client.on("collectionChanged", listener);
        const message = JSON.stringify({
            v: 1,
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
                window: { location: { protocol }, bloomReaderLite: { receive } },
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

describe("events", () => {
    test("from the frontend reach the server's handler", async () => {
        const [frontend, backend] = createInProcessTransportPair();
        const consoleLog = vi.fn();
        createServer(backend, handlers(), { consoleLog });
        createClient(frontend).emit("consoleLog", {
            logLevel: "warn",
            message: "hi",
        });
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

describe("Bloom Player's messages", () => {
    test("backButtonClicked reaches its handler", () => {
        const backButtonClicked = vi.fn();
        receiveBloomPlayerMessage({ messageType: "backButtonClicked" }, { backButtonClicked });
        expect(backButtonClicked).toHaveBeenCalledOnce();
    });

    test.each([
        [{ messageType: "updateBookProgressReport" }, "updateBookProgressReport"],
        [{ messageType: "logError", message: "x" }, "logError"],
        ["just a string", "no messageType"],
    ])("one that is unknown or not handled is logged: %j", (data, logged) => {
        const log = vi.spyOn(console, "log").mockImplementation(() => {});
        receiveBloomPlayerMessage(data, {});
        expect(log.mock.calls[0][0]).toContain(logged);
    });
});
