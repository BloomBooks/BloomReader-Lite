import type { StoredCollection } from "bloom-reader-shared/books/storedCollection";
import { beforeEach, expect, test, vi } from "vite-plus/test";

const { usbWatch } = vi.hoisted(() => ({ usbWatch: { start: vi.fn(), stop: vi.fn() } }));
const { collectionListeners, appStateListeners, urlListeners, injectJavaScript, services, removed } = vi.hoisted(() => ({
    collectionListeners: new Set<(collection: unknown) => void>(),
    appStateListeners: new Set<(state: string) => void>(),
    urlListeners: new Set<(event: { url: string }) => void>(),
    injectJavaScript: vi.fn((_script: string) => {}),
    // What the stop function took away.
    removed: [] as string[],
    services: {
        activityRecreated: () => false,
        takeSentUrls: () => undefined,
        arrivals: { bloomFolderBookAdded: vi.fn(), holdsBloomFolderBook: vi.fn(() => false), fileSent: vi.fn() },
        bookReopener: { closed: vi.fn(async () => {}) },
        consoleErrors: vi.fn(),
        downloads: { resume: vi.fn(async () => {}), setInBackground: vi.fn((_background: boolean) => {}) },
        fileOpener: { importFile: vi.fn() },
        lostBooks: {
            importArrived: vi.fn(async () => undefined),
            watchUsb: vi.fn((_listShown: () => boolean, _added: (book: unknown) => void) => usbWatch),
        },
        reader: { open: false },
        readerScreen: { appResumed: vi.fn() },
        wifiReceiver: { appStateChanged: vi.fn((_state: string) => {}), stop: vi.fn() },
    },
}));
vi.mock("./services", async () => ({
    ...services,
    transport: (await import("../api/webViewHostTransport")).createWebViewHostTransport(),
}));
vi.mock("../models/BookCollection", () => ({
    getCurrentCollection: () => ({ books: [], shelves: [] }),
    subscribeToCollectionChanges: (listener: (collection: unknown) => void) => {
        collectionListeners.add(listener);
        return () => collectionListeners.delete(listener);
    },
    syncCollectionAndFetch: async () => {},
}));
vi.mock("../storage/sdCard", () => ({ isReadInPlace: () => false }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));
vi.mock("react-native", () => ({
    AppState: {
        currentState: "active",
        addEventListener: (_event: string, listener: (state: string) => void) => {
            appStateListeners.add(listener);
            return { remove: () => appStateListeners.delete(listener) };
        },
    },
}));
vi.mock("expo-linking", () => ({
    getInitialURL: async () => null,
    addEventListener: (_event: string, listener: (event: { url: string }) => void) => {
        urlListeners.add(listener);
        return { remove: () => urlListeners.delete(listener) };
    },
}));
vi.mock("../api/api", () => ({ bridgeHandlers: () => ({ getBookCollection: () => ({ books: [], shelves: [] }) }), bridgeEventHandlers: {} }));
vi.mock("../util/appOriginModule", () => ({
    onConsoleError: () => () => removed.push("console errors"),
}));
vi.mock("expo-file-system", () => ({ Paths: { document: { uri: "file:///documents/" } } }));
vi.mock("../util/FileUtil", () => ({ safeUnlink: (path: string) => removed.push(path) }));
vi.mock("../util/ErrorLog", () => ({ errorWithStack: String, logError: () => {} }));

import { startHost } from "./startHost";
import { transport } from "./services";

const host = { showBookList: vi.fn(), openLibrary: vi.fn(), setHandlesBack: vi.fn(), setDownloadStripShown: vi.fn() };

/** The events that the page was sent, by name. */
const sent = (event: string) => injectJavaScript.mock.calls.map(([script]) => script).filter((s) => s.includes(event));

beforeEach(() => {
    vi.clearAllMocks();
    removed.length = 0;
    transport.setWebView({ injectJavaScript });
});

test("each change to the collection goes to the book list's page, with ids in place of paths", () => {
    const stop = startHost(host);
    const collection: StoredCollection = {
        books: [{ filepath: "file:///books/Owl.bloompub", title: "Owl", allTitles: {}, features: [], modifiedAt: 1 }],
        shelves: [],
    };
    for (const listener of collectionListeners) listener(collection);
    expect(injectJavaScript).toHaveBeenCalledOnce();
    const script = injectJavaScript.mock.calls[0][0];
    expect(script).toContain("collectionChanged");
    expect(script).toContain("Owl");
    expect(script).not.toContain("file:///");
    stop();
});

test("as the host starts, it adds the books in the Bloom folder and follows the downloads that ran on", () => {
    const stop = startHost(host);
    expect(services.lostBooks.importArrived).toHaveBeenCalledOnce();
    expect(services.downloads.resume).toHaveBeenCalledOnce();
    stop();
});

test("when the app leaves the front and comes back, the WiFi receiver and the page hear of each change, and the books in the Bloom folder are added again", () => {
    const stop = startHost(host);
    const appState = (state: string) => appStateListeners.forEach((listener) => listener(state));

    appState("background");
    expect(services.wifiReceiver.appStateChanged).toHaveBeenLastCalledWith("background");
    expect(sent("appActive").at(-1)).toContain('\\"active\\":false');
    expect(services.readerScreen.appResumed).not.toHaveBeenCalled();
    expect(services.lostBooks.importArrived).toHaveBeenCalledOnce();

    appState("active");
    expect(services.wifiReceiver.appStateChanged).toHaveBeenLastCalledWith("active");
    expect(sent("appActive").at(-1)).toContain('\\"active\\":true');
    expect(services.readerScreen.appResumed).toHaveBeenCalledOnce();
    expect(services.lostBooks.importArrived).toHaveBeenCalledTimes(2);
    stop();
});

test("while the app is in front, it watches for books that arrive over USB, but not while a book is open or one waits for the list", () => {
    const stop = startHost(host);
    const appState = (state: string) => appStateListeners.forEach((listener) => listener(state));
    expect(usbWatch.start).toHaveBeenCalledOnce();
    appState("background");
    expect(usbWatch.stop).toHaveBeenCalledOnce();
    appState("active");
    expect(usbWatch.start).toHaveBeenCalledTimes(2);

    const [listShown, added] = services.lostBooks.watchUsb.mock.calls[0];
    expect(listShown()).toBe(true);
    services.reader.open = true;
    expect(listShown()).toBe(false);
    services.reader.open = false;
    services.arrivals.holdsBloomFolderBook.mockReturnValueOnce(true);
    expect(listShown()).toBe(false);
    added({ id: "owl" });
    expect(services.arrivals.bloomFolderBookAdded).toHaveBeenCalledWith({ id: "owl" });

    stop();
    expect(usbWatch.stop).toHaveBeenCalledTimes(2);
});

test("a file that another app sends while the app runs brings the book list to the front and closes the open book", async () => {
    const stop = startHost(host);
    services.fileOpener.importFile.mockResolvedValue({ outcome: "added" });
    urlListeners.forEach((listener) => listener({ url: "content://mail/Owl.bloompub" }));
    await vi.waitFor(() => expect(services.arrivals.fileSent).toHaveBeenCalledWith({ outcome: "added" }));
    expect(host.showBookList).toHaveBeenCalledOnce();
    expect(services.bookReopener.closed).toHaveBeenCalledOnce();
    expect(sent("closeBook")).toHaveLength(1);
    stop();
});

test("the copy that iOS made of a file that another app sent is deleted once the file is added, and no other file", async () => {
    const stop = startHost(host);
    services.fileOpener.importFile.mockResolvedValue({ outcome: "added" });
    const send = (url: string) => urlListeners.forEach((listener) => listener({ url }));
    send("file:///elsewhere/Moon.bloompub");
    send("file:///documents/Inbox/Owl.bloompub");
    await vi.waitFor(() => expect(removed).toEqual(["file:///documents/Inbox/Owl.bloompub"]));
    expect(services.fileOpener.importFile).toHaveBeenCalledTimes(2);
    stop();
});

test("the downloads that end while the app is in the background wait until it leaves the background", () => {
    const stop = startHost(host);
    const appState = (state: string) => appStateListeners.forEach((listener) => listener(state));
    // iOS says "inactive" while the app shows behind a dialog of the system's, and on the way to the background.
    for (const state of ["inactive", "background", "active"]) appState(state);
    expect(services.downloads.setInBackground.mock.calls).toEqual([[false], [false], [true], [false]]);
    stop();
});

test("stopping takes away everything that starting set up, and stops the WiFi receiver", async () => {
    const stop = startHost(host);
    const ask = () => transport.deliver(JSON.stringify({ kind: "request", id: "1", method: "getBookCollection" }));
    // While the host runs, the bridge's server answers the page.
    ask();
    await vi.waitFor(() => expect(sent("response")).toHaveLength(1));

    stop();
    expect([collectionListeners.size, appStateListeners.size, urlListeners.size]).toEqual([0, 0, 0]);
    expect(removed).toEqual(["console errors"]);
    expect(services.wifiReceiver.stop).toHaveBeenCalledOnce();
    // The bridge's server no longer answers the page.
    injectJavaScript.mockClear();
    ask();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(injectJavaScript).not.toHaveBeenCalled();
});
