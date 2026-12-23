import type { BackendEventName } from "bloom-reader-shared/bridge/contract";
import { Color } from "bloom-reader-shared/constants/Color";
import type { BookCollection } from "bloom-reader-shared/models/BookCollection";
import type { Book } from "bloom-reader-shared/models/BookOrShelf";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { androidAppVersion } from "../../api/androidAppVersion";
import { englishMessages } from "../../l10n/messages";
import { BookList } from "./BookList";

const {
    listeners,
    showMessage,
    showProblem,
    getBookCollection,
    openBook,
    takeBookToReopen,
    takeArrivals,
    takeDownloads,
    openFileFromDevice,
    setHandlesBack,
    showBookListRequest,
    openLibrary,
    reading,
} = vi.hoisted(() => ({
    // The book list and its download bar both listen for some events.
    listeners: new Map<string, Set<(params: unknown) => void>>(),
    showMessage: vi.fn((_text: string) => {}),
    showProblem: vi.fn((_text: string, _title?: string) => {}),
    getBookCollection: vi.fn(),
    openBook: vi.fn(),
    takeBookToReopen: vi.fn(),
    takeArrivals: vi.fn(),
    takeDownloads: vi.fn(async (): Promise<object[]> => []),
    openFileFromDevice: vi.fn(),
    setHandlesBack: vi.fn(async (_params: { handles: boolean }) => {}),
    showBookListRequest: vi.fn(async () => {}),
    openLibrary: vi.fn(async () => {}),
    // What the reader tells the backend.
    reading: {
        trackEvent: vi.fn(async (_params: unknown) => {}),
        updateReadingReport: vi.fn(async (_params: unknown) => {}),
        bookClosed: vi.fn(async () => {}),
        setBookOrientation: vi.fn(async (_params: unknown) => {}),
        setNavBarShowing: vi.fn(async (_params: unknown) => {}),
    },
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            getBookCollection,
            openBook,
            openLibrary,
            getThumbnail: async () => ({ url: "data:image/png;base64,A" }),
            takeArrivals,
            getOldBloomFolder: async () => ({
                exists: false,
                hasAccess: false,
                chosenInPicker: false,
                neededForStatsId: false,
            }),
            takeBookToReopen,
            getSdCardOffer: async () => ({ offer: false }),
            getStatsId: async () => ({ statsId: null }),
            setHandlesBack,
            setDownloadStripShown: async () => {},
            takeDownloads,
            showBookList: showBookListRequest,
            ...reading,
            openFileFromDevice,
            getAppVersion: async () => androidAppVersion("1.0.0"),
            sendReadingStats: async () => ({ allSent: true }),
            startWifiReceive: async () => {},
            stopWifiReceive: async () => {},
        },
        on: (event: string, listener: (params: unknown) => void) => {
            const set = listeners.get(event) ?? new Set();
            listeners.set(event, set.add(listener));
            return () => set.delete(listener);
        },
    }),
}));
vi.mock("../../api/userMessages", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    showMessage,
    showProblem,
}));

// Tells React that act() wraps each update here, as in a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;

const play = vi.fn(async () => {});
let container: HTMLDivElement;
let root: Root;
let scrollTo: ReturnType<typeof vi.fn>;

function book(id: string, title: string): Book {
    return {
        id,
        title,
        allTitles: {},
        features: [],
        hasThumbnail: false,
        modifiedAt: 1,
        tags: [],
    };
}
const moon = book("book-1", "The Moon and the Cap");
const spider = book("book-2", "Spider");
const noDownloads = { titles: [], progress: 0 };

beforeEach(async () => {
    listeners.clear();
    showMessage.mockClear();
    showBookListRequest.mockClear();
    showProblem.mockClear();
    play.mockClear();
    vi.stubGlobal(
        "Audio",
        vi.fn(function () {
            return { play };
        })
    );
    scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    getBookCollection.mockResolvedValue({ books: [moon], shelves: [] });
    takeArrivals.mockReset().mockResolvedValue([]);
    takeDownloads.mockClear();
    openBook.mockReset();
    takeBookToReopen.mockReset().mockResolvedValue({ bookId: null, shelfIds: [] });
    setHandlesBack.mockClear();
    Object.values(reading).forEach((method) => method.mockClear());
    openFileFromDevice.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await showBookList();
});

async function showBookList() {
    await act(async () =>
        root.render(
            <IntlProvider locale="en" messages={englishMessages}>
                <BookList />
            </IntlProvider>
        )
    );
}

afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

function send(event: BackendEventName, params: unknown) {
    act(() => listeners.get(event)?.forEach((listener) => listener(params)));
}

/** A download ends: the backend says so, and the download strip takes it. */
async function downloadEnded(change: object) {
    takeDownloads.mockResolvedValueOnce([change]);
    await act(async () => listeners.get("downloadsEnded")?.forEach((listener) => listener({})));
}

function collection(...books: Book[]): BookCollection {
    return { books, shelves: [] };
}

const row = (bookId: string) =>
    container.querySelector(`[data-item-key="book:${bookId}"] > div`)!;
const highlighted = (bookId: string) =>
    getComputedStyle(row(bookId)).backgroundColor === Color.newBookHighlight;

const downloadStrip = () => container.querySelector('[role="status"]')?.textContent;

test("a new book that arrives is highlighted and scrolled to once it is in the list, with its sound and its message in the download strip", async () => {
    await downloadEnded({ added: spider, downloads: noDownloads });
    expect(downloadStrip()).toContain("Spider added or updated");
    expect(showMessage).not.toHaveBeenCalled();
    expect(play).toHaveBeenCalledOnce();
    // The collection that holds the book has not come yet.
    expect(scrollTo).not.toHaveBeenCalled();

    send("collectionChanged", collection(moon, spider));
    expect(highlighted("book-2")).toBe(true);
    expect(highlighted("book-1")).toBe(false);
    expect(scrollTo).toHaveBeenCalledOnce();

    // The backend sends the collection again whenever the book list shows. That does not scroll the list again.
    send("collectionChanged", collection(moon, spider));
    expect(scrollTo).toHaveBeenCalledOnce();
});

test("a download that ended before the list could hear of it shows in the strip as the list starts, with its sound and highlight", async () => {
    act(() => root.unmount());
    root = createRoot(container);
    // A book that the system downloaded while the app was not running, which waits in the backend.
    takeDownloads.mockClear().mockResolvedValueOnce([{ added: spider, downloads: noDownloads }]);
    await showBookList();
    expect(takeDownloads).toHaveBeenCalledOnce();
    expect(downloadStrip()).toContain("Spider added or updated");
    expect(play).toHaveBeenCalledOnce();
    send("collectionChanged", collection(moon, spider));
    expect(highlighted("book-2")).toBe(true);
});

test("a book that is downloaded again is highlighted and scrolled to at once, and the highlight moves from the book before", async () => {
    await downloadEnded({ added: spider, downloads: noDownloads });
    send("collectionChanged", collection(moon, spider));

    await downloadEnded({ added: moon, downloads: noDownloads });
    expect(highlighted("book-1")).toBe(true);
    expect(highlighted("book-2")).toBe(false);
    expect(scrollTo).toHaveBeenCalledTimes(2);
});

test("the highlighted book, downloaded again after its collection came, is scrolled to again", async () => {
    await downloadEnded({ added: spider, downloads: noDownloads });
    send("collectionChanged", collection(moon, spider));
    expect(scrollTo).toHaveBeenCalledOnce();

    send("collectionChanged", collection(moon, spider));
    await downloadEnded({ added: spider, downloads: noDownloads });
    expect(scrollTo).toHaveBeenCalledTimes(2);
});

test("a download that fails says so in the download strip", async () => {
    await downloadEnded({ downloads: noDownloads, failed: true });
    expect(downloadStrip()).toContain("A problem occurred while downloading that book.");
    expect(showMessage).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
});

test("the progress bar shows while a download runs, and goes when it is cancelled", () => {
    send("downloadsChanged", {
        downloads: { titles: ["Spider"], progress: 0.3 },
    });
    expect(container.textContent).toContain("Downloading Spider");

    send("downloadsChanged", { downloads: noDownloads });
    expect(container.textContent).not.toContain("Downloading");
    expect(showMessage).not.toHaveBeenCalled();
});

test("a book that cannot be opened says so in one message, and the book list stays", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    openBook.mockRejectedValue(new Error("The book could not be unpacked."));
    const before = window.location.href;
    await act(async () =>
        container.querySelector<HTMLElement>('[data-item-key="book:book-1"]')!.click()
    );
    expect(openBook).toHaveBeenCalledWith({ bookId: "book-1", shelfIds: [] });
    expect(showMessage.mock.calls).toEqual([["Unable to open book"]]);
    expect(window.location.href).toBe(before);
    expect(row("book-1")).not.toBeNull();
    expect(document.querySelector("iframe")).toBeNull();
});

const getMoreBooks = () =>
    [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Get more books"))!;

test('while a book is being unpacked, a tap on another book, on a shelf or on "Get more books" does nothing, and the first book opens', async () => {
    const animals = { id: "animals", label: [{ en: "Animals" }], name: "Animals", color: "ffcc00", tags: [] };
    send("collectionChanged", { books: [moon, spider], shelves: [animals] });
    let unpacked!: (result: { url: string }) => void;
    openBook.mockReturnValueOnce(new Promise((resolve) => (unpacked = resolve)));
    const tap = (key: string) =>
        act(async () => container.querySelector<HTMLElement>(`[data-item-key="${key}"]`)!.click());

    await tap("book:book-1");
    await tap("book:book-2");
    await tap("book:book-1");
    await tap("shelf:animals");
    await act(async () => getMoreBooks().click());
    expect(openLibrary).not.toHaveBeenCalled();
    expect(openBook.mock.calls).toEqual([[{ bookId: "book-1", shelfIds: [] }]]);
    expect(row("book-2")).not.toBeNull();

    await act(async () => unpacked({ url: "file:///open/Moon.htm" }));
    expect(document.querySelector("iframe")?.src).toContain("Moon.htm");
});

test("after a book that could not be opened, the next tap opens a book", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    openBook.mockRejectedValueOnce(new Error("The book could not be unpacked."));
    openBook.mockResolvedValueOnce({ url: "file:///open/Moon.htm" });
    const tap = () => act(async () => container.querySelector<HTMLElement>('[data-item-key="book:book-1"]')!.click());
    await tap();
    await tap();
    expect(document.querySelector("iframe")?.src).toContain("Moon.htm");
});

test('"Get more books" asks the backend to open Bloom Library, and the page stays', async () => {
    const before = window.location.href;
    await act(async () => getMoreBooks().click());
    expect(openLibrary).toHaveBeenCalledOnce();
    expect(window.location.href).toBe(before);
});

/** Shows the book list again, as the app does when it loads the page. */
async function reloadBookList() {
    act(() => root.unmount());
    root = createRoot(container);
    await showBookList();
}

test("a book that another app sent before the list loaded is added as the list starts, highlighted with its sound and message", async () => {
    takeArrivals.mockResolvedValue([{ outcome: "added", item: spider }]);
    getBookCollection.mockResolvedValue(collection(moon, spider));
    await reloadBookList();
    expect(showMessage).toHaveBeenCalledWith("Spider added or updated");
    expect(play).toHaveBeenCalledOnce();
    expect(highlighted("book-2")).toBe(true);
    expect(scrollTo).toHaveBeenCalledOnce();
});

test("a file that another app sends while the list is loaded is asked for and highlighted", async () => {
    expect(takeArrivals).toHaveBeenCalledOnce();
    takeArrivals.mockResolvedValue([{ outcome: "added", item: moon }]);
    await act(async () => send("arrivalsWaiting", {}));
    expect(takeArrivals).toHaveBeenCalledTimes(2);
    expect(showMessage).toHaveBeenCalledWith("The Moon and the Cap added or updated");
    expect(highlighted("book-1")).toBe(true);
});

test("a bundle that is added shows only in the list, with no message or highlight, as in the existing Bloom Reader", async () => {
    takeArrivals.mockResolvedValue([{ outcome: "bundleAdded" }]);
    await act(async () => send("arrivalsWaiting", {}));
    expect(showMessage).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
    expect(highlighted("book-1")).toBe(false);
});

test("each book of a bundle that cannot be read is named as it is renamed, as in the existing Bloom Reader, also when the bundle then failed", async () => {
    takeArrivals.mockResolvedValue([
        { outcome: "bundleAdded", renamed: ["Spider.bloompub-BAD"] },
        { outcome: "failed", problem: "noSpace", fileName: "Mine.bloombundle", renamed: ["Owl.bloompub-BAD"] },
    ]);
    await act(async () => send("arrivalsWaiting", {}));
    expect(showMessage.mock.calls).toEqual([
        ["Renaming invalid book to Spider.bloompub-BAD"],
        ["Renaming invalid book to Owl.bloompub-BAD"],
    ]);
    expect(showProblem.mock.calls).toEqual([["Not enough space on the device for all the books in this bundle."]]);
});

test.each([
    [
        "notBloomFile",
        "photo.jpg",
        "This does not appear to be a Bloom Reader file. Try files ending with .bloompub, .bloombundle, .bloomshelf, or .bloomd.",
    ],
    // Android drops the unescaped quotes around %1$s in the existing Bloom Reader's string, and so does the converter.
    [
        "unreadableBook",
        "Spider.bloompub",
        "Bloom Reader was not able to read the book Spider.bloompub.",
        // The title of the existing Bloom Reader's dialog for it.
        "Failed to import book.",
    ],
    ["unreadableBundle", "Mine.bloombundle", "There was a problem reading Mine.bloombundle. Try downloading it again."],
    ["noSpace", "Mine.bloombundle", "Not enough space on the device for all the books in this bundle."],
])("a file that is not added because of %s says so in one dialog", async (problem, fileName, ...dialog) => {
    takeArrivals.mockResolvedValue([{ outcome: "failed", problem, fileName }]);
    await act(async () => send("arrivalsWaiting", {}));
    expect(showProblem.mock.calls).toEqual([dialog]);
    expect(showMessage).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
});

async function clickDrawerItem(label: string) {
    await act(async () =>
        container.querySelector<HTMLElement>('[aria-label="Open navigation drawer"]')!.click()
    );
    const item = [...document.querySelectorAll<HTMLElement>(".MuiListItemButton-root")].find(
        (b) => b.textContent === label
    )!;
    await act(async () => item.click());
}

test.each(["Open BloomPUB file", "Open BloomBundle file"])(
    "the drawer's %s adds the file that the user picks, and highlights it",
    async (label) => {
        openFileFromDevice.mockResolvedValue({ outcome: "added", item: moon });
        await clickDrawerItem(label);
        expect(openFileFromDevice).toHaveBeenCalledOnce();
        expect(showMessage).toHaveBeenCalledWith("The Moon and the Cap added or updated");
        expect(highlighted("book-1")).toBe(true);
    }
);

test("a picker that the user closes without a file does nothing", async () => {
    openFileFromDevice.mockResolvedValue({ outcome: "none" });
    await clickDrawerItem("Open BloomPUB file");
    expect(openFileFromDevice).toHaveBeenCalledOnce();
    expect(showMessage).not.toHaveBeenCalled();
});

test("the last book that arrived over WiFi is highlighted and announced when the WiFi screen closes, without a second sound", async () => {
    await act(async () => container.querySelector<HTMLElement>("header button")!.click());
    const wifiItem = () =>
        [...document.querySelectorAll<HTMLElement>(".MuiListItemButton-root")].find(
            (b) => b.textContent === "Receive books via WiFi"
        );
    for (let i = 0; i < 100 && !wifiItem(); i++)
        await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    await act(async () => wifiItem()!.click());
    send("wifiProgress", { step: "done", item: moon });
    send("wifiProgress", { step: "done", item: spider });
    send("collectionChanged", collection(moon, spider));
    // The screen played the sound; the list does nothing until the screen closes.
    play.mockClear();
    expect(showMessage).not.toHaveBeenCalled();
    expect(highlighted("book-2")).toBe(false);

    const ok = [...document.querySelectorAll<HTMLElement>(".MuiDialog-paper button")].find(
        (b) => b.textContent === "OK"
    )!;
    await act(async () => ok.click());
    expect(showMessage.mock.calls).toEqual([["Spider added or updated"]]);
    expect(highlighted("book-2")).toBe(true);
    expect(highlighted("book-1")).toBe(false);
    expect(play).not.toHaveBeenCalled();
});

describe("a book open in Bloom Player's frame", () => {
    const frame = () => document.querySelector<HTMLIFrameElement>("iframe");
    const list = () => container.querySelector<HTMLElement>("[data-item-key]")!.parentElement!;
    const bookUrl = "file:///cache/open/moon/The%20Moon%20and%20the%20Cap.htm";
    // Bloom Player's window. The test DOM loads no page into a frame.
    let frameWindow: {
        postMessage: ReturnType<typeof vi.fn>;
        console: { error: (...values: unknown[]) => void };
        addEventListener: ReturnType<typeof vi.fn>;
    };
    const postedToBloomPlayer = () =>
        frameWindow.postMessage.mock.calls.map(([data]) => JSON.parse(data as string));
    beforeEach(() => {
        frameWindow = { postMessage: vi.fn(), console: { error: () => {} }, addEventListener: vi.fn() };
        vi.spyOn(HTMLIFrameElement.prototype, "contentWindow", "get").mockReturnValue(
            frameWindow as unknown as Window
        );
    });

    async function openMoon() {
        openBook.mockResolvedValue({ url: bookUrl });
        await act(async () => container.querySelector<HTMLElement>('[data-item-key="book:book-1"]')!.click());
    }
    /** What a window posts to the book list, as Bloom Player posts from its frame. */
    function postToList(message: unknown, source: unknown = frameWindow) {
        const event = new MessageEvent("message", { data: JSON.stringify(message) });
        Object.defineProperty(event, "source", { value: source });
        act(() => window.dispatchEvent(event));
    }

    test("opens over the list, which stays as it was underneath, out of reach of screen readers", async () => {
        const rowBefore = row("book-1");
        await openMoon();
        const src = new URL(frame()!.getAttribute("src")!, "file:///www/index.html");
        expect(src.pathname).toBe("/www/bloom-player/bloomplayer.htm");
        expect(src.searchParams.get("url")).toBe(bookUrl);
        expect(src.searchParams.get("backButtonIcon")).toBe("arrow");
        expect(src.searchParams.get("showBackButton")).toBe("true");
        expect(row("book-1")).toBe(rowBefore);
        expect(list().getAttribute("aria-hidden")).toBe("true");
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: true });
    });

    test.each<[string, () => void]>([
        ["Bloom Player's Back", () => postToList({ messageType: "backButtonClicked" })],
        ["Android's Back", () => send("backPressed", {})],
        ["the backend, when another app sends a file,", () => send("closeBook", {})],
    ])("%s closes it, tells the backend, and leaves the list as it was", async (_case, close) => {
        const rowBefore = row("book-1");
        await openMoon();
        close();
        expect(frame()).toBeNull();
        expect(reading.bookClosed).toHaveBeenCalledOnce();
        expect(row("book-1")).toBe(rowBefore);
        expect(list().getAttribute("aria-hidden")).not.toBe("true");
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: false });
    });

    test("a message that another window posts is ignored", async () => {
        await openMoon();
        postToList({ messageType: "backButtonClicked" }, window);
        expect(frame()).not.toBeNull();
    });

    test("Bloom Player's analytics events and reading progress go to the backend, and its logError to the log", async () => {
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        await openMoon();
        postToList({ messageType: "sendAnalytics", event: "BookOrShelf opened", params: { title: "Moon" } });
        postToList({ messageType: "updateBookProgressReport", event: "Pages Read", params: { pages: 2 } });
        postToList({ messageType: "logError", message: "oops" });
        postToList({ messageType: "hideNavBar" });
        expect(reading.trackEvent).toHaveBeenCalledWith({ event: "BookOrShelf opened", params: { title: "Moon" } });
        expect(reading.updateReadingReport).toHaveBeenCalledWith({ event: "Pages Read", params: { pages: 2 } });
        expect(error).toHaveBeenCalledWith("[Bloom Player] oops");
        expect(frame()).not.toBeNull();
        error.mockRestore();
    });

    test("the book's properties that Bloom Player reports go to the backend, which locks the book's orientation", async () => {
        await openMoon();
        postToList({ messageType: "reportBookProperties", params: { canRotate: false, landscape: true } });
        expect(reading.setBookOrientation).toHaveBeenCalledWith({ canRotate: false, landscape: true });
    });

    test("Bloom Player's showNavBar and hideNavBar go to the backend, which shows or hides the navigation bar", async () => {
        await openMoon();
        postToList({ messageType: "showNavBar" });
        postToList({ messageType: "hideNavBar" });
        expect(reading.setNavBarShowing.mock.calls).toEqual([[{ showing: true }], [{ showing: false }]]);
    });

    test("once Bloom Player has loaded, it gets no page data back, as in the existing Bloom Reader, and its console errors go to the log", async () => {
        await openMoon();
        postToList({ messageType: "storePageData", key: "p2.answer", value: "B" });
        await act(async () => frame()!.dispatchEvent(new Event("load")));
        // A keyboard starts in the book.
        expect(document.activeElement).toBe(frame());
        expect(postedToBloomPlayer()).toEqual([]);

        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        frameWindow.console.error("Audio failed");
        expect(error).toHaveBeenCalledWith("[Bloom Player]", "Audio failed");
        const uncaught = frameWindow.addEventListener.mock.calls.find(([type]) => type === "error")![1];
        uncaught({ error: { message: "x is undefined", stack: "TypeError: x is undefined\n at page.js" } });
        expect(error).toHaveBeenLastCalledWith("[Bloom Player]", "Uncaught error:", "TypeError: x is undefined\n at page.js");
        error.mockRestore();
    });

    test("a window whose console is out of reach is only warned about", async () => {
        Object.defineProperty(frameWindow, "console", {
            get: () => {
                throw new DOMException("Blocked a frame from accessing a cross-origin frame.", "SecurityError");
            },
        });
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        await openMoon();
        await act(async () => frame()!.dispatchEvent(new Event("load")));
        expect(warn).toHaveBeenCalledOnce();
        warn.mockRestore();
        expect(frame()).not.toBeNull();
    });

    test("Bloom Player pauses when the app goes to the background, which hides the page, and resumes when it returns", async () => {
        await openMoon();
        let state: DocumentVisibilityState = "hidden";
        vi.spyOn(document, "visibilityState", "get").mockImplementation(() => state);
        act(() => document.dispatchEvent(new Event("visibilitychange")));
        state = "visible";
        act(() => document.dispatchEvent(new Event("visibilitychange")));
        expect(postedToBloomPlayer()).toEqual([
            { messageType: "control", pause: true },
            { messageType: "control", resume: true },
        ]);
    });

    test("Bloom Player pauses while the app is not active though the page shows, as in split screen, and each change is posted once", async () => {
        await openMoon();
        let state: DocumentVisibilityState = "visible";
        vi.spyOn(document, "visibilityState", "get").mockImplementation(() => state);
        send("appActive", { active: false });
        // Going Home then also hides the page, which changes nothing more.
        state = "hidden";
        act(() => document.dispatchEvent(new Event("visibilitychange")));
        state = "visible";
        act(() => document.dispatchEvent(new Event("visibilitychange")));
        send("appActive", { active: true });
        expect(postedToBloomPlayer()).toEqual([
            { messageType: "control", pause: true },
            { messageType: "control", resume: true },
        ]);
    });

    test("what arrives while it is open waits until it closes", async () => {
        await openMoon();
        takeArrivals.mockClear().mockResolvedValue([{ outcome: "added", item: spider }]);
        await act(async () => send("arrivalsWaiting", {}));
        expect(takeArrivals).toHaveBeenCalledOnce();
        expect(showMessage).not.toHaveBeenCalled();

        await act(async () => send("backPressed", {}));
        expect(showMessage).toHaveBeenCalledWith("Spider added or updated");
    });

    test("what the list asked for before a book opened, and that comes back after, waits until the book closes", async () => {
        let answer: (arrivals: unknown[]) => void = () => {};
        takeArrivals.mockClear().mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
        await act(async () => send("arrivalsWaiting", {}));
        expect(takeArrivals).toHaveBeenCalledOnce();
        await openMoon();
        await act(async () => answer([{ outcome: "added", item: spider }]));
        expect(showMessage).not.toHaveBeenCalled();

        await act(async () => send("backPressed", {}));
        expect(showMessage).toHaveBeenCalledWith("Spider added or updated");
    });

    test("a download that finishes while it is open is announced at once, with its sound, as the existing Bloom Reader does", async () => {
        await openMoon();
        play.mockClear();
        await downloadEnded({ added: spider, downloads: noDownloads });
        expect(play).toHaveBeenCalledOnce();
        // The strip is under the book, so the message shows over the book in its place, once.
        expect(showMessage.mock.calls).toEqual([["Spider added or updated"]]);
        expect(downloadStrip()).not.toContain("Spider added or updated");
        expect(frame()).not.toBeNull();
    });

    test("a download that fails while it is open says so over the book", async () => {
        await openMoon();
        await downloadEnded({ downloads: noDownloads, failed: true });
        expect(showMessage).toHaveBeenCalledWith("A problem occurred while downloading that book.");
    });
});

describe("a file that opens as it arrives", () => {
    const playerUrl = () =>
        new URL(document.querySelector("iframe")!.getAttribute("src")!, "bloomreader://app/index.html");
    const bookShown = () => playerUrl().searchParams.get("url");
    const arrive = (...arrivals: object[]) => {
        takeArrivals.mockResolvedValueOnce(arrivals);
        return act(async () => send("arrivalsWaiting", {}));
    };

    test("a book that is added opens, and is highlighted under it without a sound or a message", async () => {
        openBook.mockResolvedValue({ url: "bloomreader://book/1/Spider.htm" });
        await arrive({ outcome: "added", item: spider, open: true });
        send("collectionChanged", collection(moon, spider));
        expect(openBook.mock.calls).toEqual([[{ bookId: "book-2", shelfIds: [] }]]);
        expect(bookShown()).toBe("bloomreader://book/1/Spider.htm");
        expect(highlighted("book-2")).toBe(true);
        expect(play).not.toHaveBeenCalled();
        expect(showMessage).not.toHaveBeenCalled();
    });

    test("a book that is not in the collection opens by the id that the backend gives", async () => {
        openBook.mockResolvedValue({ url: "bloomreader://book/1/Source.htm" });
        await arrive({ outcome: "opened", bookId: "book-7" });
        expect(openBook.mock.calls).toEqual([[{ bookId: "book-7", shelfIds: [] }]]);
        expect(bookShown()).toBe("bloomreader://book/1/Source.htm");
    });

    test("it opens in place of the book that shows, which the backend closes first", async () => {
        openBook.mockResolvedValueOnce({ url: "bloomreader://book/1/Moon.htm" });
        await act(async () => container.querySelector<HTMLElement>('[data-item-key="book:book-1"]')!.click());
        openBook.mockResolvedValueOnce({ url: "bloomreader://book/2/Spider.htm" });
        takeArrivals.mockResolvedValueOnce([{ outcome: "added", item: spider, open: true }]);
        await act(async () => {
            for (const event of ["closeBook", "arrivalsWaiting"])
                listeners.get(event)?.forEach((listener) => listener({}));
        });
        expect(bookShown()).toBe("bloomreader://book/2/Spider.htm");
        expect(reading.bookClosed).toHaveBeenCalledOnce();
    });

    test("it shows, not a book that the user chose before it and that takes longer to unpack", async () => {
        let unpacked!: (result: { url: string }) => void;
        openBook.mockReturnValueOnce(new Promise((resolve) => (unpacked = resolve)));
        await act(async () => container.querySelector<HTMLElement>('[data-item-key="book:book-1"]')!.click());
        openBook.mockResolvedValueOnce({ url: "bloomreader://book/2/Spider.htm" });
        await arrive({ outcome: "added", item: spider, open: true });
        await act(async () => unpacked({ url: "bloomreader://book/1/Moon.htm" }));
        expect(bookShown()).toBe("bloomreader://book/2/Spider.htm");
    });

    test("it takes the place of a book that came to show while the file was being added", async () => {
        openBook.mockResolvedValueOnce({ url: "bloomreader://book/1/Moon.htm" });
        await act(async () => container.querySelector<HTMLElement>('[data-item-key="book:book-1"]')!.click());
        openBook.mockResolvedValueOnce({ url: "bloomreader://book/2/Spider.htm" });
        // The backend sent its closeBook before the first book showed, so nothing has closed that book.
        await arrive({ outcome: "added", item: spider, open: true });
        expect(bookShown()).toBe("bloomreader://book/2/Spider.htm");
        expect(reading.bookClosed).toHaveBeenCalledOnce();
    });
});

test.each([
    [true, "true", "false"],
    [undefined, "false", "true"],
])("with inWindow %s, Bloom Player's bar shows from the start: %s, and has no full-screen button: %s", async (inWindow, showsBar, hidesButton) => {
    openBook.mockResolvedValue({ url: "bloomreader://book/1/Moon.htm", inWindow });
    await act(async () => container.querySelector<HTMLElement>('[data-item-key="book:book-1"]')!.click());
    const params = new URL(document.querySelector("iframe")!.getAttribute("src")!, "bloomreader://app/").searchParams;
    expect(params.get("initiallyShowAppBar")).toBe(showsBar);
    expect(params.get("hideFullScreenButton")).toBe(hidesButton);
});

test("READ NOW in the download strip leaves Bloom Library and opens the book that was downloaded", async () => {
    openBook.mockResolvedValue({ url: "file:///books/Spider/Spider.htm" });
    send("downloadsChanged", { downloads: { titles: ["Spider"], progress: 0.5 } });
    await downloadEnded({ added: spider, downloads: noDownloads });
    send("collectionChanged", collection(moon, spider));
    const readNow = [...container.querySelectorAll<HTMLElement>('[role="status"] button')].find(
        (b) => b.textContent === "Read Now"
    )!;
    await act(async () => readNow.click());
    expect(showBookListRequest).toHaveBeenCalledOnce();
    expect(openBook).toHaveBeenCalledWith({ bookId: "book-2", shelfIds: [] });
    expect(document.querySelector("iframe")).not.toBeNull();
    expect(downloadStrip()).toBeUndefined();
});

describe("as the list appears, the book that the backend gives to reopen", () => {
    async function showBookListAfresh() {
        act(() => root.unmount());
        root = createRoot(container);
        await showBookList();
    }

    test("opens at its first page, as the existing Bloom Reader comes back to its open book", async () => {
        takeBookToReopen.mockResolvedValue({ bookId: "book-1", shelfIds: [] });
        openBook.mockResolvedValue({ url: "file:///cache/open/moon/Moon.htm" });
        await showBookListAfresh();
        expect(openBook).toHaveBeenCalledExactlyOnceWith({ bookId: "book-1", shelfIds: [] });
        const src = new URL(document.querySelector("iframe")!.getAttribute("src")!, "file:///www/index.html");
        expect(src.searchParams.get("url")).toBe("file:///cache/open/moon/Moon.htm");
        expect(src.searchParams.has("start-page")).toBe(false);
    });

    test("does not open when the user has tapped a book before the backend gave it", async () => {
        let give!: (book: { bookId: string; shelfIds: string[] }) => void;
        takeBookToReopen.mockReturnValue(new Promise((resolve) => (give = resolve)));
        openBook.mockResolvedValue({ url: "file:///cache/open/moon/Moon.htm" });
        await showBookListAfresh();
        await act(async () => (row("book-1") as HTMLElement).click());
        await act(async () => give({ bookId: "book-2", shelfIds: [] }));
        expect(openBook).toHaveBeenCalledExactlyOnceWith({ bookId: "book-1", shelfIds: [] });
    });

    test("when there is none, leaves the list showing", async () => {
        await showBookListAfresh();
        expect(takeBookToReopen).toHaveBeenCalled();
        expect(openBook).not.toHaveBeenCalled();
        expect(document.querySelector("iframe")).toBeNull();
    });
});