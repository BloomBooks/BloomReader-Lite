import vm from "node:vm";
import type { StoredCollection } from "bloom-reader-shared/books/storedCollection";
import { createClient } from "bloom-reader-shared/bridge/client";
import { createServer, sendEvent } from "bloom-reader-shared/bridge/server";
import { createWebViewPageTransport } from "bloom-reader-shared/bridge/webView";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { appCapabilities } from "../util/appCapabilities";

const { thumbnails, deleteBookOrShelf, openURL, sharing, composeAsync, emailErrorLog, writeToErrorLog, hideKeyboard } = vi.hoisted(() => ({
    thumbnails: new Map<string, string>(),
    deleteBookOrShelf: vi.fn(async (_book: unknown) => {}),
    openURL: vi.fn(async (_url: string) => {}),
    sharing: {
        shareBook: vi.fn((_path: string, _title: string) => {}),
        shareBundle: vi.fn(async (_paths: string[], _title: string) => ({ cancelled: false })),
        cancelBundle: vi.fn(),
        shareApp: vi.fn(async (_title: string) => {}),
        shareText: vi.fn(async (_options: unknown) => {}),
    },
    composeAsync: vi.fn(async (_options: unknown) => ({ status: "sent" })),
    emailErrorLog: vi.fn(async (_compose: unknown, _file: unknown) => {}),
    writeToErrorLog: vi.fn((_message: string) => {}),
    hideKeyboard: vi.fn(async () => {}),
}));

const { services, readingReport, statsId } = vi.hoisted(() => ({
    services: {
        downloads: { cancelAll: vi.fn() },
        arrivals: { take: vi.fn(() => []) },
        fileOpener: { pickAndImport: vi.fn() },
        wifiReceiver: { start: vi.fn(), stop: vi.fn() },
        lostBooks: { getOldBloomFolder: vi.fn(), importLostBooks: vi.fn() },
        bloomFolder: { requestPermission: vi.fn(async () => false) },
        reader: { open: false },
        readerScreen: { bookOpened: vi.fn(), bookProperties: vi.fn(), navBar: vi.fn(), bookClosed: vi.fn() },
        bookReopener: {
            opened: vi.fn(async (_book: { path: string; shelfIds: string[] }) => {}),
            closed: vi.fn(async () => {}),
            pageEnded: vi.fn(async (_crashed: boolean) => {}),
            take: vi.fn(async (): Promise<{ path: string; shelfIds: string[] } | undefined> => undefined),
        },
    },
    readingReport: { bookOpened: vi.fn(), bookClosed: vi.fn(), send: vi.fn(), updateProgress: vi.fn() },
    statsId: { get: vi.fn(async () => undefined), needsBloomFolder: vi.fn(async () => false) },
}));
vi.mock("../storage/sdCard", () => ({ sdCardBooks: {}, isReadInPlace: () => false }));
vi.mock("../host/services", () => services);
vi.mock("../analytics/appAnalytics", () => ({ readingReport, statsId, showsLocationCheck: () => false }));

// Expo gives the app the config that app.config.js makes, as Constants.expoConfig.
vi.mock("expo-constants", async () => ({
    default: { expoConfig: (await import("../../app.config.js")).default },
}));
vi.mock("expo-linking", () => ({ openURL }));
// The host answers as it does on Android.
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));

// Here the app's pages are file:// pages, as on iOS; appOrigin.test.ts covers the URLs of the Android app origin.
vi.mock("../util/appOriginModule", async () => ({
    pages: (await import("../util/appOrigin")).appPages(undefined, "file:///cache/www"),
}));
vi.mock("../models/BookCollection", () => ({ deleteBookOrShelf }));
vi.mock("../storage/BookStorage", () => ({
    thumbnailUrl: async (path: string) => thumbnails.get(path),
    openBookForReading: async (path: string) =>
        `file:///cache/open/${path.replace(/\.bloompub$/, "")}`,
}));
vi.mock("../storage/sharing", () => ({ sharing }));
vi.mock("expo-mail-composer", () => ({ composeAsync }));
vi.mock("../util/emailErrorLog", () => ({ emailErrorLog }));
vi.mock("../util/bloomReaderAndroid", () => ({ bloomReaderAndroid: { hideKeyboard } }));
vi.mock("../util/ErrorLog", () => ({
    errorLogFile: () => ({ uri: "file:///documents/bloomreader-errors.log", exists: true }),
    writeToErrorLog,
}));
vi.mock("../util/FileUtil", () => ({
    findHtmFile: () => "The Moon & the Cap.htm",
}));

const { appPageEnded, bridgeHandlers, bridgeEventHandlers } = await import("./api");
const { bookIdFor } = await import("./bookIds");
const { createWebViewHostTransport } = await import("./webViewHostTransport");

const storedCollection: StoredCollection = {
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
    vi.clearAllMocks();
    thumbnails.clear();
});

/**
 * The native host and a page in a fake WebView, joined as in the app: the page posts through window.postMessage, and
 * the host injects scripts that run in the page.
 */
function hostAndPage(
    showBookList = vi.fn(),
    getCollection = (): StoredCollection => storedCollection,
    openLibrary = vi.fn()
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
            openLibrary,
            setHandlesBack: vi.fn(),
            setDownloadStripShown: vi.fn(),
        })
    );
    const client = createClient(createWebViewPageTransport(window), {
        timeoutMs: 1000,
    });
    return { client, hostTransport, showBookList };
}

test.each([true, false])("sendReadingStats sends the waiting analytics events and says whether all went (%s)", async (allSent) => {
    const { setAnalyticsClient } = await import("../analytics/analytics");
    const sendAll = vi.fn(async () => allSent);
    setAnalyticsClient({ track: vi.fn(), trackWithLocation: vi.fn(), identify: vi.fn(), sendAll });
    try {
        const { client } = hostAndPage();
        await expect(client.methods.sendReadingStats()).resolves.toEqual({ allSent });
        expect(sendAll).toHaveBeenCalledOnce();
    } finally {
        setAnalyticsClient(undefined);
    }
});

test.each([
    [{ outcome: "searched", failed: [] }, 1],
    [{ outcome: "cancelled" }, 0],
])("importLostBooks gives the search's result, and reads the Stats ID once the folder may be read (%o)", async (result, reads) => {
    services.lostBooks.importLostBooks.mockResolvedValue(result);
    const { client } = hostAndPage();
    await expect(client.methods.importLostBooks({ pickFolder: true })).resolves.toEqual(result);
    expect(statsId.get).toHaveBeenCalledTimes(reads);
});

test.each([
    [true, "statsId"],
    [false, "none"],
] as const)("getStartFolderRequest, with the Stats ID's need of the folder %s, gives %s", async (needsFolder, request) => {
    statsId.needsBloomFolder.mockResolvedValue(needsFolder);
    const { client } = hostAndPage();
    await expect(client.methods.getStartFolderRequest()).resolves.toEqual({ request });
});

test.each([true, false])("requestOldBloomFolderPermission says whether the storage permission was granted (%s)", async (granted) => {
    services.bloomFolder.requestPermission.mockResolvedValue(granted);
    const { client } = hostAndPage();
    await expect(client.methods.requestOldBloomFolderPermission()).resolves.toEqual({ granted });
});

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
        client.methods.openBook({ bookId: bookA, shelfIds: [] })
    ).resolves.toEqual({
        url: "file:///cache/open/file:///books/a/The%20Moon%20%26%20the%20Cap.htm",
    });
});

test("openBook starts the book's reading time and marks a book open, once the book is unpacked; bookClosed sends the reading report and marks none open", async () => {
    const { client } = hostAndPage();
    await client.methods.openBook({ bookId: bookA, shelfIds: [] });
    expect(readingReport.bookOpened).toHaveBeenCalledOnce();
    expect(services.reader.open).toBe(true);

    await client.methods.bookClosed();
    expect(readingReport.bookClosed).toHaveBeenCalledOnce();
    expect(services.reader.open).toBe(false);
});

test("when the app's page process ends with a book open, the book's reading report is sent, no book is open, and WiFi receiving stops", async () => {
    const { client } = hostAndPage();
    await client.methods.openBook({ bookId: bookA, shelfIds: [] });
    appPageEnded(false);
    expect(readingReport.bookClosed).toHaveBeenCalledOnce();
    expect(services.reader.open).toBe(false);
    expect(services.wifiReceiver.stop).toHaveBeenCalledOnce();
});

test("the reader's screen hears of the book opening, of its properties and of its closing, also when the page process ends", async () => {
    const { client } = hostAndPage();
    await client.methods.openBook({ bookId: bookA, shelfIds: [] });
    expect(services.readerScreen.bookOpened).toHaveBeenCalledOnce();
    await client.methods.setBookOrientation({ canRotate: false, landscape: true });
    expect(services.readerScreen.bookProperties).toHaveBeenCalledWith({ canRotate: false, landscape: true });
    await client.methods.setNavBarShowing({ showing: true });
    expect(services.readerScreen.navBar).toHaveBeenCalledWith(true);
    await client.methods.bookClosed();
    expect(services.readerScreen.bookClosed).toHaveBeenCalledOnce();
    appPageEnded(false);
    expect(services.readerScreen.bookClosed).toHaveBeenCalledTimes(2);
});

test("openBook keeps the book's path and its shelves to reopen, bookClosed forgets them, and the end of the page process keeps them for the new page", async () => {
    const { client } = hostAndPage();
    await client.methods.openBook({ bookId: bookA, shelfIds: ["s1", "s2"] });
    expect(services.bookReopener.opened).toHaveBeenCalledExactlyOnceWith({
        path: "file:///books/a.bloompub",
        shelfIds: ["s1", "s2"],
    });
    await client.methods.bookClosed();
    expect(services.bookReopener.closed).toHaveBeenCalledOnce();
    appPageEnded(false);
    expect(services.bookReopener.closed).toHaveBeenCalledOnce();
    expect(services.bookReopener.pageEnded).toHaveBeenCalledExactlyOnceWith(false);
});

test.each([
    ["the book to reopen, with its shelves, though the collection has not been read yet", { path: "file:///books/new.bloompub", shelfIds: ["s1"] }, { bookId: bookIdFor("file:///books/new.bloompub"), shelfIds: ["s1"] }],
    ["no book", undefined, { bookId: null, shelfIds: [] }],
])("takeBookToReopen gives %s", async (_, book, answer) => {
    services.bookReopener.take.mockResolvedValue(book);
    const { client } = hostAndPage(vi.fn(), () => ({ books: [], shelves: [] }));
    await expect(client.methods.takeBookToReopen()).resolves.toEqual(answer);
});
test("closeKeyboard, Bloom Library's close_keyboard, hides the on-screen keyboard", async () => {
    const { client } = hostAndPage();
    await client.methods.closeKeyboard();
    expect(hideKeyboard).toHaveBeenCalledOnce();
});

test("Bloom Player's analytics events and reading progress reach the reading report", async () => {
    const { client } = hostAndPage();
    await client.methods.trackEvent({ event: "BookOrShelf opened", params: { title: "A" } });
    await client.methods.updateReadingReport({ event: "Pages Read", params: { pages: 2 } });
    expect(readingReport.send.mock.calls).toEqual([["BookOrShelf opened", { title: "A" }]]);
    expect(readingReport.updateProgress.mock.calls).toEqual([["Pages Read", { pages: 2 }]]);
});

test("takeArrivals gives what arrived", async () => {
    services.arrivals.take.mockReturnValue([{ outcome: "bundleAdded" }] as never);
    const { client } = hostAndPage();
    await expect(client.methods.takeArrivals()).resolves.toEqual([{ outcome: "bundleAdded" }]);
});

test("openBook with an id that the page was never given gets an error", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { client } = hostAndPage();
    await expect(
        client.methods.openBook({ bookId: "file:///books/a.bloompub", shelfIds: [] })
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

test("openLibrary calls the host's openLibrary", async () => {
    const openLibrary = vi.fn();
    const { client } = hostAndPage(vi.fn(), undefined, openLibrary);
    await client.methods.openLibrary();
    expect(openLibrary).toHaveBeenCalledOnce();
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

test("deleteShelf deletes the stored shelf that the id names, which deletes what is on it too", async () => {
    deleteBookOrShelf.mockClear();
    const shelf = {
        id: "animals",
        label: [{ en: "Animals" }],
        color: "ffcc00",
        tags: [],
        filepath: "file:///books/Animals.bloomshelf",
        modifiedAt: 1,
    };
    const { client } = hostAndPage(vi.fn(), () => ({
        ...storedCollection,
        shelves: [shelf],
    }));
    await client.methods.deleteShelf({ shelfId: "animals" });
    expect(deleteBookOrShelf).toHaveBeenCalledExactlyOnceWith(shelf);
});

test("deleteShelf with an id that the collection lacks gets an error and deletes nothing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    deleteBookOrShelf.mockClear();
    const { client } = hostAndPage();
    await expect(
        client.methods.deleteShelf({ shelfId: "animals" })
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

test("getAppVersion gives the version in app.config.js, and on Android every feature of the drawer and the store page", async () => {
    const appConfig = (await import("../../app.config.js")).default;
    const { client } = hostAndPage();
    expect(appConfig.version).toMatch(/^\d+\.\d+\.\d+$/);
    await expect(client.methods.getAppVersion()).resolves.toEqual({
        version: appConfig.version,
        ...appCapabilities("android", false),
    });
});

test.each(["https://bloomlibrary.org", "mailto:someone@example.org"])(
    "openExternally opens %s outside the app",
    async (url) => {
        const { client } = hostAndPage();
        await client.methods.openExternally({ url });
        expect(openURL.mock.calls).toEqual([[url]]);
    }
);

test.each(["javascript:alert(1)", "file:///books/a.bloompub", "bloomlibrary.org"])(
    "openExternally refuses %s",
    async (url) => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        const { client } = hostAndPage();
        await expect(client.methods.openExternally({ url })).rejects.toThrow();
        expect(openURL).not.toHaveBeenCalled();
    }
);

describe("sharing", () => {
    const shelf = {
        id: "animals",
        label: [{ en: "Animals" }],
        color: "ffcc00",
        tags: [],
        filepath: "file:///books/Animals.bloomshelf",
        modifiedAt: 1,
    };
    const withShelf = { ...storedCollection, shelves: [shelf] };
    beforeEach(() => Object.values(sharing).forEach((fn) => fn.mockClear()));

    test("shareBook shares the file of the book that the id names", async () => {
        const { client } = hostAndPage();
        await client.methods.shareBook({ bookId: bookA, dialogTitle: "Share A" });
        expect(sharing.shareBook.mock.calls).toEqual([["file:///books/a.bloompub", "Share A"]]);
    });

    test("shareBundle bundles the files of the books and shelves that the ids name, and gives its result", async () => {
        sharing.shareBundle.mockResolvedValueOnce({ cancelled: true });
        const { client } = hostAndPage(vi.fn(), () => withShelf);
        await expect(
            client.methods.shareBundle({
                bookIds: [bookA, bookWithoutThumbnail],
                shelfIds: ["animals"],
                dialogTitle: "Share Books via",
            })
        ).resolves.toEqual({ cancelled: true });
        expect(sharing.shareBundle.mock.calls).toEqual([
            [
                [
                    "file:///books/a.bloompub",
                    "file:///books/no-thumbnail.bloompub",
                    "file:///books/Animals.bloomshelf",
                ],
                "Share Books via",
            ],
        ]);
    });

    test("shareBook and shareBundle with an id that the collection lacks get an error and share nothing", async () => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        const { client } = hostAndPage();
        await expect(
            client.methods.shareBook({ bookId: "file:///books/a.bloompub", dialogTitle: "t" })
        ).rejects.toMatchObject({ code: "handler-error" });
        await expect(
            client.methods.shareBundle({ bookIds: [bookA], shelfIds: ["animals"], dialogTitle: "t" })
        ).rejects.toMatchObject({ code: "handler-error" });
        expect(sharing.shareBook).not.toHaveBeenCalled();
        expect(sharing.shareBundle).not.toHaveBeenCalled();
    });

    test("cancelShareBundle, shareApp and shareText reach the sharing", async () => {
        const { client } = hostAndPage();
        await client.methods.cancelShareBundle();
        await client.methods.shareApp({ dialogTitle: "Share App via" });
        const text = { text: "Read", subject: "Bloom Reader", dialogTitle: "Share Link via" };
        await client.methods.shareText(text);
        expect(sharing.cancelBundle).toHaveBeenCalledOnce();
        expect(sharing.shareApp.mock.calls).toEqual([["Share App via"]]);
        expect(sharing.shareText.mock.calls).toEqual([[text]]);
    });
});

describe("the error log", () => {
    test("emailErrorLog emails the log's file through the mail composer", async () => {
        const { client } = hostAndPage();
        await client.methods.emailErrorLog();
        expect(emailErrorLog.mock.calls).toEqual([
            [composeAsync, { uri: "file:///documents/bloomreader-errors.log", exists: true }],
        ]);
    });

    test("a page's console errors go to the error log, and its other lines do not", () => {
        writeToErrorLog.mockClear();
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        bridgeEventHandlers.consoleLog!({ logLevel: "warn", message: "slow" });
        bridgeEventHandlers.consoleLog!({ logLevel: "error", message: "Uncaught error: boom" });
        bridgeEventHandlers.consoleLog!({ logLevel: "error", message: "Could not load", optionalParams: [{ code: 404 }] });
        expect(writeToErrorLog.mock.calls).toEqual([
            ["[WEBVIEW] Uncaught error: boom"],
            ['[WEBVIEW] Could not load {"code":404}'],
        ]);
    });
});
