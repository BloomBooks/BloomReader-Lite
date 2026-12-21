import type { BackendEventName } from "bloom-reader-shared/dist/bridge/contract";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import type { BookCollection } from "bloom-reader-shared/dist/models/BookCollection";
import type { Book } from "bloom-reader-shared/dist/models/BookOrShelf";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { englishMessages } from "../../l10n/messages";
import { BookList } from "./BookList";

const {
    listeners,
    showToast,
    getBookCollection,
    getDownloads,
    openBook,
    importReceivedFile,
    openFileFromDevice,
} = vi.hoisted(() => ({
    // The book list and its download bar both listen for some events.
    listeners: new Map<string, Set<(params: unknown) => void>>(),
    showToast: vi.fn(async (_params: { message: string }) => {}),
    getBookCollection: vi.fn(),
    getDownloads: vi.fn(),
    openBook: vi.fn(),
    importReceivedFile: vi.fn(),
    openFileFromDevice: vi.fn(),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            getBookCollection,
            getDownloads,
            openBook,
            getThumbnail: async () => ({ url: "data:image/png;base64,A" }),
            showToast,
            importReceivedFile,
            takeFirstRunOffer: async () => ({ offer: false }),
            takeArrivedBook: async () => ({ outcome: "none" }),
            setHandlesBack: async () => {},
            openFileFromDevice,
            getAppVersion: async () => ({ version: "1.0.0" }),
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
    showToast.mockClear();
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
    getDownloads.mockResolvedValue({ titles: [], progress: 0 });
    importReceivedFile.mockReset().mockResolvedValue({ outcome: "none" });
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

function collection(...books: Book[]): BookCollection {
    return { books, shelves: [] };
}

const row = (bookId: string) =>
    container.querySelector(`[data-item-key="book:${bookId}"] > div`)!;
const highlighted = (bookId: string) =>
    getComputedStyle(row(bookId)).backgroundColor === Color.newBookHighlight;

test("a new book that arrives is highlighted and scrolled to once it is in the list, with its sound and message", () => {
    send("downloadsChanged", { added: spider, downloads: noDownloads });
    expect(showToast).toHaveBeenCalledWith({
        message: "Spider added or updated",
    });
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

test("a book that is downloaded again is highlighted and scrolled to at once, and the highlight moves from the book before", () => {
    send("downloadsChanged", { added: spider, downloads: noDownloads });
    send("collectionChanged", collection(moon, spider));

    send("downloadsChanged", { added: moon, downloads: noDownloads });
    expect(highlighted("book-1")).toBe(true);
    expect(highlighted("book-2")).toBe(false);
    expect(scrollTo).toHaveBeenCalledTimes(2);
});

test("the highlighted book, downloaded again after its collection came, is scrolled to again", () => {
    send("downloadsChanged", { added: spider, downloads: noDownloads });
    send("collectionChanged", collection(moon, spider));
    expect(scrollTo).toHaveBeenCalledOnce();

    send("collectionChanged", collection(moon, spider));
    send("downloadsChanged", { added: spider, downloads: noDownloads });
    expect(scrollTo).toHaveBeenCalledTimes(2);
});

test("a download that fails says so", () => {
    send("downloadsChanged", { downloads: noDownloads, failed: true });
    expect(showToast).toHaveBeenCalledWith({
        message: "A problem occurred while downloading that book.",
    });
    expect(play).not.toHaveBeenCalled();
});

test("the progress bar shows while a download runs, and goes when it is cancelled", () => {
    send("downloadsChanged", {
        downloads: { titles: ["Spider"], progress: 0.3 },
    });
    expect(container.textContent).toContain("Downloading Spider");

    send("downloadsChanged", { downloads: noDownloads });
    expect(container.textContent).not.toContain("Downloading");
    expect(showToast).not.toHaveBeenCalled();
});

test("a book list that loads while a download runs shows its bar", async () => {
    act(() => root.unmount());
    root = createRoot(container);
    getDownloads.mockResolvedValue({ titles: ["Spider"], progress: 0.5 });
    await showBookList();
    expect(container.textContent).toContain("Downloading Spider");
});
test("a book that cannot be opened says so in one message, and the book list stays", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    openBook.mockRejectedValue(new Error("The book could not be unpacked."));
    const before = window.location.href;
    await act(async () =>
        container.querySelector<HTMLElement>('[data-item-key="book:book-1"]')!.click()
    );
    expect(openBook).toHaveBeenCalledWith({ bookId: "book-1" });
    expect(showToast.mock.calls).toEqual([[{ message: "Unable to open book" }]]);
    expect(window.location.href).toBe(before);
    expect(row("book-1")).not.toBeNull();
});
/** Shows the book list again, as the app does when it loads the page. */
async function reloadBookList() {
    act(() => root.unmount());
    root = createRoot(container);
    await showBookList();
}

test("a book that another app sent before the list loaded is added as the list starts, highlighted with its sound and message", async () => {
    importReceivedFile.mockResolvedValue({ outcome: "added", item: spider });
    getBookCollection.mockResolvedValue(collection(moon, spider));
    await reloadBookList();
    expect(showToast).toHaveBeenCalledWith({ message: "Spider added or updated" });
    expect(play).toHaveBeenCalledOnce();
    expect(highlighted("book-2")).toBe(true);
    expect(scrollTo).toHaveBeenCalledOnce();
});

test("a file that another app sends while the list is loaded is asked for and highlighted", async () => {
    expect(importReceivedFile).toHaveBeenCalledOnce();
    importReceivedFile.mockResolvedValue({ outcome: "added", item: moon });
    await act(async () => send("fileReceived", {}));
    expect(importReceivedFile).toHaveBeenCalledTimes(2);
    expect(showToast).toHaveBeenCalledWith({ message: "The Moon and the Cap added or updated" });
    expect(highlighted("book-1")).toBe(true);
});

test("a bundle that is added shows only in the list, with no message or highlight, as in the existing Bloom Reader", async () => {
    importReceivedFile.mockResolvedValue({ outcome: "bundleAdded" });
    await act(async () => send("fileReceived", {}));
    expect(showToast).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
    expect(highlighted("book-1")).toBe(false);
});

test.each([
    [
        "notBloomFile",
        "photo.jpg",
        "This does not appear to be a Bloom Reader file. Try files ending with .bloompub, .bloombundle, .bloomshelf, or .bloomd.",
    ],
    // Android drops the unescaped quotes around %1$s in the existing Bloom Reader's string, and so does the converter.
    ["unreadableBook", "Spider.bloompub", "Bloom Reader was not able to read the book Spider.bloompub."],
    ["unreadableBundle", "Mine.bloombundle", "There was a problem reading Mine.bloombundle. Try downloading it again."],
    ["noSpace", "Mine.bloombundle", "Not enough space on the device for all the books in this bundle."],
])("a file that is not added because of %s says so in one message", async (problem, fileName, message) => {
    importReceivedFile.mockResolvedValue({ outcome: "failed", problem, fileName });
    await act(async () => send("fileReceived", {}));
    expect(showToast.mock.calls).toEqual([[{ message }]]);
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
        expect(showToast).toHaveBeenCalledWith({ message: "The Moon and the Cap added or updated" });
        expect(highlighted("book-1")).toBe(true);
    }
);

test("a picker that the user closes without a file does nothing", async () => {
    openFileFromDevice.mockResolvedValue({ outcome: "none" });
    await clickDrawerItem("Open BloomPUB file");
    expect(openFileFromDevice).toHaveBeenCalledOnce();
    expect(showToast).not.toHaveBeenCalled();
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
    expect(showToast).not.toHaveBeenCalled();
    expect(highlighted("book-2")).toBe(false);

    const ok = [...document.querySelectorAll<HTMLElement>(".MuiDialog-paper button")].find(
        (b) => b.textContent === "OK"
    )!;
    await act(async () => ok.click());
    expect(showToast.mock.calls).toEqual([[{ message: "Spider added or updated" }]]);
    expect(highlighted("book-2")).toBe(true);
    expect(highlighted("book-1")).toBe(false);
    expect(play).not.toHaveBeenCalled();
});
