import type { FileImport, WifiProgress } from "bloom-reader-shared/bridge/contract";
import type { Book } from "bloom-reader-shared/models/BookOrShelf";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

// The receiver's own device uses these. The receiver's tests give it a fake device instead, and the device's tests a
// fake native module.
const native = vi.hoisted(() => ({ module: null as unknown }));
vi.mock("expo", () => ({ requireOptionalNativeModule: () => native.module }));
vi.mock("expo-file-system", () => ({ File: class {} }));
vi.mock("../constants/Locations", () => ({ Locations: {} }));
const safeUnlink = vi.hoisted(() => vi.fn());
vi.mock("../util/FileUtil", () => ({ newCacheFolder: () => "file:///cache/wifi/1", safeUnlink }));
vi.mock("./openFiles", () => ({ fileIn: () => "" }));
vi.mock("../util/deviceDetails", () => ({ wifiDeviceName: () => "" }));

import { createWifiReceiver, WifiDevice, wifiDevice } from "./wifiReceive";

const SENDER = "192.168.1.20";

function advertisement(fields: Record<string, unknown>): string {
    return JSON.stringify({ protocolVersion: "2.0", sender: "OFFICE-PC", ...fields });
}

function bookFor(title: string): Book {
    return {
        id: title,
        title,
        allTitles: {},
        tags: [],
        features: [],
        hasThumbnail: false,
        modifiedAt: 1,
    };
}

/** A device on a WiFi network, whose books folder holds the books given, with their version.txt. */
function fakeDevice(books: Record<string, string | undefined> = {}) {
    let onAdvertisement: ((message: string, senderAddress: string) => void) | undefined;
    let server: Parameters<WifiDevice["startFileServer"]>[0] | undefined;
    const answer = vi.fn<(added: boolean) => void>();
    const d = {
        network: vi.fn<WifiDevice["network"]>(() => '"HomeNet"'),
        listen: vi.fn<WifiDevice["listen"]>((listener) => {
            onAdvertisement = listener;
        }),
        stopListening: vi.fn(() => {
            onAdvertisement = undefined;
        }),
        bookFileFor: (title: string) =>
            title in books ? `file:///books/${encodeURIComponent(title)}.bloompub` : undefined,
        versionOf: async (path: string) => {
            const title = decodeURIComponent(path.slice("file:///books/".length, -".bloompub".length));
            return books[title];
        },
        startFileServer: vi.fn<WifiDevice["startFileServer"]>((events) => {
            server = events;
        }),
        stopFileServer: vi.fn(() => {
            server = undefined;
        }),
        deviceAddress: () => "192.168.1.31",
        deviceName: () => "Pixel 7",
        sendRequest: vi.fn<WifiDevice["sendRequest"]>(async () => {}),
        importBook: vi.fn<WifiDevice["importBook"]>(
            async (uri): Promise<FileImport> => ({
                outcome: "added",
                item: bookFor(decodeURIComponent(uri.slice(uri.lastIndexOf("/") + 1, -".bloompub".length))),
            })
        ),
        remove: vi.fn<WifiDevice["remove"]>(),
    };
    return {
        device: d satisfies WifiDevice,
        /** Delivers a packet, and waits for the receiver to finish with it. */
        async broadcast(message: string, from = SENDER) {
            onAdvertisement?.(message, from);
            await new Promise((resolve) => setTimeout(resolve));
        },
        isListening: () => onAdvertisement !== undefined,
        /** Sends the book to the server: whole at the URI, or broken when the URI is undefined. */
        async sendBook(uri: string | undefined) {
            if (!server) throw new Error("No server is running.");
            const events = server;
            events.receiving();
            events.received(uri === undefined ? undefined : { uri, answer });
            await new Promise((resolve) => setTimeout(resolve));
        },
        /** What Bloom Editor was answered about each book that arrived whole: whether the book was added. */
        answer,
        serverRunning: () => server !== undefined,
    };
}

function setUp(books?: Record<string, string | undefined>) {
    const fake = fakeDevice(books);
    const progress: WifiProgress[] = [];
    const receiver = createWifiReceiver(fake.device, (p) => progress.push(p));
    return { fake, progress, receiver };
}

describe("starting", () => {
    test("says that it looks on the WiFi network, and listens", () => {
        const { fake, progress, receiver } = setUp();
        receiver.start();
        expect(progress).toEqual([{ step: "looking", network: '"HomeNet"' }]);
        expect(fake.isListening()).toBe(true);
    });

    test("looks on the phone's own hotspot", () => {
        const { fake, progress, receiver } = setUp();
        fake.device.network.mockReturnValue(null);
        receiver.start();
        expect(progress).toEqual([{ step: "looking", network: null }]);
        expect(fake.isListening()).toBe(true);
    });

    test("does not listen without WiFi", () => {
        const { fake, progress, receiver } = setUp();
        fake.device.network.mockReturnValue(undefined);
        receiver.start();
        expect(progress).toEqual([{ step: "noWifi" }]);
        expect(fake.device.listen).not.toHaveBeenCalled();
    });
});

describe("an advertisement", () => {
    test("for a book that the phone lacks asks the sender for it", async () => {
        const { fake, progress, receiver } = setUp();
        receiver.start();
        await fake.broadcast(advertisement({ title: "The Moon", version: "v1" }));
        expect(progress.slice(1)).toEqual([
            { step: "requesting", title: "The Moon", sender: "OFFICE-PC", newVersion: false },
        ]);
        expect(fake.serverRunning()).toBe(true);
        expect(fake.device.sendRequest).toHaveBeenCalledOnce();
        const [address, message] = fake.device.sendRequest.mock.calls[0];
        expect(address).toBe(SENDER);
        expect(JSON.parse(message)).toEqual({ deviceAddress: "192.168.1.31", deviceName: "Pixel 7" });
    });

    test("for another version of a book that the phone has asks for the new version", async () => {
        const { fake, progress, receiver } = setUp({ "The Moon": "v1" });
        receiver.start();
        await fake.broadcast(advertisement({ title: "The Moon", version: "v2" }));
        expect(progress[1]).toEqual({
            step: "requesting",
            title: "The Moon",
            sender: "OFFICE-PC",
            newVersion: true,
        });
    });

    test("for a book on the phone with no version.txt asks for it as a new version", async () => {
        const { fake, progress, receiver } = setUp({ "The Moon": undefined });
        receiver.start();
        await fake.broadcast(advertisement({ title: "The Moon", version: "v1" }));
        expect(progress[1]).toMatchObject({ step: "requesting", newVersion: true });
    });

    test("for the version that the phone has is reported once, and not asked for", async () => {
        const { fake, progress, receiver } = setUp({ "The Moon": "\uFEFFv1" });
        receiver.start();
        await fake.broadcast(advertisement({ title: "The Moon", version: "v1" }));
        await fake.broadcast(advertisement({ title: "The Moon", version: "v1" }));
        expect(progress.slice(1)).toEqual([{ step: "alreadyHave", title: "The Moon" }]);
        expect(fake.device.sendRequest).not.toHaveBeenCalled();
    });

    test("for a book found up to date and then deleted asks for it", async () => {
        const books: Record<string, string | undefined> = { "The Moon": "v1" };
        const { fake, receiver } = setUp(books);
        receiver.start();
        await fake.broadcast(advertisement({ title: "The Moon", version: "v1" }));
        delete books["The Moon"];
        await fake.broadcast(advertisement({ title: "The Moon", version: "v1" }));
        expect(fake.device.sendRequest).toHaveBeenCalledOnce();
    });

    test("that is not a book advertisement is ignored", async () => {
        const { fake, progress, receiver } = setUp();
        receiver.start();
        await fake.broadcast("not json");
        await fake.broadcast(JSON.stringify({ title: "No version" }));
        expect(progress).toHaveLength(1);
        expect(fake.device.sendRequest).not.toHaveBeenCalled();
    });

    test.each([
        ["1.0", "editorTooOld"],
        ["3.0", "readerTooOld"],
    ] as const)("over protocol %s reports %s once, and asks for nothing", async (version, step) => {
        const { fake, progress, receiver } = setUp();
        receiver.start();
        await fake.broadcast(advertisement({ title: "A", version: "v", protocolVersion: version }));
        await fake.broadcast(advertisement({ title: "B", version: "v", protocolVersion: version }));
        expect(progress.slice(1)).toEqual([{ step }]);
        expect(fake.device.sendRequest).not.toHaveBeenCalled();
    });

    test("after a request, the next three are ignored, and the fourth asks again", async () => {
        const { fake, receiver } = setUp();
        receiver.start();
        const ad = advertisement({ title: "The Moon", version: "v1" });
        await fake.broadcast(ad);
        for (let i = 0; i < 3; i++) await fake.broadcast(ad);
        expect(fake.device.sendRequest).toHaveBeenCalledOnce();
        await fake.broadcast(ad);
        expect(fake.device.sendRequest).toHaveBeenCalledTimes(2);
        // The server that the first request started still runs.
        expect(fake.device.startFileServer).toHaveBeenCalledOnce();
    });
});

describe("a book that arrives", () => {
    async function requested(books?: Record<string, string | undefined>) {
        const setup = setUp(books);
        setup.receiver.start();
        await setup.fake.broadcast(advertisement({ title: "The Moon", version: "v1" }));
        return setup;
    }

    test("is added to the collection and reported, and its file is deleted", async () => {
        const { fake, progress } = await requested();
        await fake.sendBook("file:///cache/wifi/The%20Moon.bloompub");
        expect(fake.device.importBook).toHaveBeenCalledWith("file:///cache/wifi/The%20Moon.bloompub");
        expect(fake.device.remove).toHaveBeenCalledWith("file:///cache/wifi/The%20Moon.bloompub");
        expect(progress.slice(2)).toEqual([
            { step: "downloading" },
            { step: "done", item: bookFor("The Moon") },
        ]);
        expect(fake.serverRunning()).toBe(false);
    });

    test("is answered as added only once it has been added", async () => {
        const { fake } = await requested();
        let finishImport: (result: FileImport) => void = () => {};
        fake.device.importBook.mockReturnValue(
            new Promise((resolve) => {
                finishImport = resolve;
            })
        );
        await fake.sendBook("file:///cache/wifi/The%20Moon.bloompub");
        expect(fake.answer).not.toHaveBeenCalled();
        finishImport({ outcome: "added", item: bookFor("The Moon") });
        await new Promise((resolve) => setTimeout(resolve));
        expect(fake.answer.mock.calls).toEqual([[true]]);
    });

    test.each([
        ["is damaged", async (): Promise<FileImport> => ({ outcome: "failed", fileName: "The Moon.bloompub", problem: "unreadableBook" })],
        [
            "stops the import",
            async (): Promise<FileImport> => {
                throw new Error("The disk is full.");
            },
        ],
    ])("that %s is answered as not added", async (_, importBook) => {
        const { fake } = await requested();
        fake.device.importBook.mockImplementation(importBook);
        await fake.sendBook("file:///cache/wifi/The%20Moon.bloompub");
        expect(fake.answer.mock.calls).toEqual([[false]]);
    });

    test("is not reported as up to date when it is advertised again", async () => {
        const { fake, progress } = await requested();
        await fake.sendBook("file:///cache/wifi/The%20Moon.bloompub");
        progress.length = 0;
        // The phone now has the version advertised; the skipped advertisements come first.
        const ad = advertisement({ title: "The Moon", version: "v1" });
        fake.device.bookFileFor = () => "file:///books/The%20Moon.bloompub";
        fake.device.versionOf = async () => "v1";
        for (let i = 0; i < 4; i++) await fake.broadcast(ad);
        expect(progress).toEqual([]);
        expect(fake.device.sendRequest).toHaveBeenCalledOnce();
    });

    test("is asked for when the phone's own copy is damaged", async () => {
        const { fake, receiver } = setUp({ "The Moon": "v1" });
        fake.device.versionOf = async () => {
            throw new Error("not a zip");
        };
        receiver.start();
        await fake.broadcast(advertisement({ title: "The Moon", version: "v1" }));
        expect(fake.device.sendRequest).toHaveBeenCalledOnce();
    });

    test("in place of a version found up to date makes that version one to ask for again", async () => {
        const books: Record<string, string | undefined> = { "The Moon": "v1" };
        const { fake, receiver } = setUp(books);
        receiver.start();
        await fake.broadcast(advertisement({ title: "The Moon", version: "v1" }));
        await fake.broadcast(advertisement({ title: "The Moon", version: "v2" }));
        books["The Moon"] = "v2";
        await fake.sendBook("file:///cache/wifi/The%20Moon.bloompub");
        // After the three skipped, the old version is offered again, and the phone now has v2.
        const old = advertisement({ title: "The Moon", version: "v1" });
        for (let i = 0; i < 4; i++) await fake.broadcast(old);
        expect(fake.device.sendRequest).toHaveBeenCalledTimes(2);
    });

    test("that broke off is reported as a failure, and asked for again", async () => {
        const { fake, progress } = await requested();
        await fake.sendBook(undefined);
        expect(fake.device.importBook).not.toHaveBeenCalled();
        expect(progress.slice(2)).toEqual([{ step: "downloading" }, { step: "failed" }]);
        expect(fake.serverRunning()).toBe(false);
        const ad = advertisement({ title: "The Moon", version: "v1" });
        for (let i = 0; i < 4; i++) await fake.broadcast(ad);
        expect(fake.device.sendRequest).toHaveBeenCalledTimes(2);
        expect(fake.serverRunning()).toBe(true);
    });

    test("that cannot be added is reported as a failure, and its file is deleted", async () => {
        const { fake, progress } = await requested();
        fake.device.importBook.mockResolvedValue({
            outcome: "failed",
            fileName: "The Moon.bloompub",
            problem: "unreadableBook",
        });
        await fake.sendBook("file:///cache/wifi/The%20Moon.bloompub");
        expect(progress[progress.length - 1]).toEqual({ step: "failed" });
        expect(fake.device.remove).toHaveBeenCalledWith("file:///cache/wifi/The%20Moon.bloompub");
    });

    test("ignores advertisements while it arrives", async () => {
        const { fake, receiver } = setUp();
        receiver.start();
        await fake.broadcast(advertisement({ title: "The Moon", version: "v1" }));
        let finishImport: (result: FileImport) => void = () => {};
        fake.device.importBook.mockReturnValue(
            new Promise((resolve) => {
                finishImport = resolve;
            })
        );
        await fake.sendBook("file:///cache/wifi/The%20Moon.bloompub");
        for (let i = 0; i < 5; i++) await fake.broadcast(advertisement({ title: "Other", version: "v1" }));
        expect(fake.device.sendRequest).toHaveBeenCalledOnce();
        finishImport({ outcome: "added", item: bookFor("The Moon") });
        await new Promise((resolve) => setTimeout(resolve));
        // The three after the request are skipped only once the book is in, as in the existing Bloom Reader.
        for (let i = 0; i < 4; i++) await fake.broadcast(advertisement({ title: "Other", version: "v1" }));
        expect(fake.device.sendRequest).toHaveBeenCalledTimes(2);
    });
});

describe("stopping", () => {
    test("stops listening and the server", async () => {
        const { fake, receiver } = setUp();
        receiver.start();
        await fake.broadcast(advertisement({ title: "The Moon", version: "v1" }));
        receiver.stop();
        expect(fake.isListening()).toBe(false);
        expect(fake.device.stopFileServer).toHaveBeenCalled();
    });

    test("the app going to the background stops listening, and its return starts again from the top", async () => {
        const { fake, progress, receiver } = setUp({ "The Moon": "v1" });
        receiver.start();
        await fake.broadcast(advertisement({ title: "The Moon", version: "v1" }));
        receiver.appStateChanged("background");
        expect(fake.isListening()).toBe(false);
        receiver.appStateChanged("active");
        expect(fake.isListening()).toBe(true);
        // The new run reports the book again, as the existing Bloom Reader's new service does.
        await fake.broadcast(advertisement({ title: "The Moon", version: "v1" }));
        expect(progress).toEqual([
            { step: "looking", network: '"HomeNet"' },
            { step: "alreadyHave", title: "The Moon" },
            { step: "looking", network: '"HomeNet"' },
            { step: "alreadyHave", title: "The Moon" },
        ]);
    });

    test("the app's return does not start listening after the screen closed", () => {
        const { fake, progress, receiver } = setUp();
        receiver.start();
        receiver.appStateChanged("background");
        receiver.stop();
        receiver.appStateChanged("active");
        expect(fake.isListening()).toBe(false);
        expect(progress).toHaveLength(1);
    });

    test("the app's state changes nothing while the screen is closed", () => {
        const { fake, progress, receiver } = setUp();
        receiver.appStateChanged("background");
        receiver.appStateChanged("active");
        expect(fake.device.listen).not.toHaveBeenCalled();
        expect(progress).toEqual([]);
    });

    test("a book that arrives after the screen closed is not reported", async () => {
        const { fake, progress, receiver } = setUp();
        receiver.start();
        await fake.broadcast(advertisement({ title: "The Moon", version: "v1" }));
        let finishImport: (result: FileImport) => void = () => {};
        fake.device.importBook.mockReturnValue(
            new Promise((resolve) => {
                finishImport = resolve;
            })
        );
        await fake.sendBook("file:///cache/wifi/The%20Moon.bloompub");
        receiver.stop();
        const reported = progress.length;
        finishImport({ outcome: "added", item: bookFor("The Moon") });
        await new Promise((resolve) => setTimeout(resolve));
        expect(progress).toHaveLength(reported);
        // Bloom Editor still hears that the book was added.
        expect(fake.answer.mock.calls).toEqual([[true]]);
    });
});

describe("the device", () => {
    /** A native module whose file server reports the book given, or a failure, when `arrive` is called. */
    function fakeNative() {
        const listeners: Record<string, (event: { server: number; uri?: string | null }) => void> = {};
        const answerBook = vi.fn();
        const stopFileServer = vi.fn();
        native.module = {
            startFileServer: () => 7,
            stopFileServer,
            answerBook,
            addListener: (event: string, listener: (event: { server: number }) => void) => {
                listeners[event] = listener;
                return { remove: () => {} };
            },
        };
        return { arrive: (uri: string | null) => listeners.onFileReceived({ server: 7, uri }), answerBook, stopFileServer };
    }

    afterEach(() => {
        native.module = null;
        safeUnlink.mockClear();
    });

    test("deletes a book that arrived with its server's folder, so no folder is left in the cache", () => {
        const fake = fakeNative();
        const device = wifiDevice(vi.fn());
        device.startFileServer({ receiving: () => {}, received: () => {} });
        fake.arrive("file:///cache/wifi/1/The%20Moon.bloompub");
        // The receiver stops the server before it adds the book, which still needs the folder.
        device.stopFileServer();
        expect(safeUnlink).not.toHaveBeenCalled();
        device.remove("file:///cache/wifi/1/The%20Moon.bloompub");
        expect(safeUnlink).toHaveBeenCalledWith("file:///cache/wifi/1");
    });

    test("answers the server that took the book, also after that server stopped", () => {
        const fake = fakeNative();
        const device = wifiDevice(vi.fn());
        const received = vi.fn<Parameters<WifiDevice["startFileServer"]>[0]["received"]>();
        device.startFileServer({ receiving: () => {}, received });
        fake.arrive("file:///cache/wifi/1/The%20Moon.bloompub");
        device.stopFileServer();
        // The stopped server keeps the book's connection.
        expect(fake.stopFileServer.mock.calls).toEqual([[true]]);
        received.mock.calls[0][0]?.answer(false);
        expect(fake.answerBook.mock.calls).toEqual([[7, false]]);
    });

    test.each([
        ["a book failed", (fake: ReturnType<typeof fakeNative>) => fake.arrive(null)],
        ["no book came", () => {}],
    ])("deletes the server's folder when it stops after %s", (_, happen) => {
        const fake = fakeNative();
        const device = wifiDevice(vi.fn());
        device.startFileServer({ receiving: () => {}, received: () => {} });
        happen(fake);
        device.stopFileServer();
        expect(safeUnlink).toHaveBeenCalledWith("file:///cache/wifi/1");
        // A book that arrives whole after this has nobody to add it, so the server does not wait for an answer.
        expect(fake.stopFileServer.mock.calls).toEqual([[false]]);
    });
});
