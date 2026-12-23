import type { BackendEventName } from "bloom-reader-shared/bridge/contract";
import { Color } from "bloom-reader-shared/constants/Color";
import type { Book } from "bloom-reader-shared/models/BookOrShelf";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { androidAppVersion } from "../../api/androidAppVersion";
import { englishMessages } from "../../l10n/messages";
import { BookList } from "./BookList";
import { LONG_PRESS_MS } from "./useLongPress";

const { listeners, takeDownloads, setHandlesBack, deleteBook, openBook } = vi.hoisted(() => ({
    takeDownloads: vi.fn(async (): Promise<object[]> => []),
    listeners: new Map<string, Set<(params: unknown) => void>>(),
    setHandlesBack: vi.fn(async (_params: { handles: boolean }) => {}),
    deleteBook: vi.fn(async (_params: { bookId: string }) => {}),
    openBook: vi.fn(() => new Promise(() => {})),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            getAppVersion: async () => androidAppVersion("1.0.0"),
            getBookCollection: async () => ({ books: [moon, spider], shelves: [] }),
            getThumbnail: async () => ({ url: "data:image/png;base64,A" }),
            openBook,
            setHandlesBack,
            setDownloadStripShown: async () => {},
            takeDownloads,
            deleteBook,
            takeArrivals: async () => [],
            getOldBloomFolder: async () => ({
                exists: false,
                hasAccess: false,
                chosenInPicker: false,
                neededForStatsId: false,
            }),
            takeBookToReopen: async () => ({ bookId: null, shelfIds: [] }),
            getSdCardOffer: async () => ({ offer: false }),
            getStatsId: async () => ({ statsId: null }),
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

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
    listeners.clear();
    setHandlesBack.mockClear();
    deleteBook.mockClear();
    openBook.mockClear();
    vi.stubGlobal("Audio", vi.fn(function () {
        return { play: async () => {} };
    }));
    vi.stubGlobal("scrollTo", vi.fn());
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
        root.render(
            <IntlProvider locale="en" messages={englishMessages}>
                <BookList />
            </IntlProvider>
        )
    );
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

const row = (bookId: string) =>
    container.querySelector(`[data-item-key="book:${bookId}"]`)!;
const selected = (bookId: string) =>
    getComputedStyle(row(bookId).firstElementChild!).backgroundColor ===
    Color.accent;
const button = (label: string) =>
    document.querySelector<HTMLElement>(`button[aria-label="${label}"]`);
const textButton = (text: string) =>
    [...document.querySelectorAll<HTMLElement>("button")].find(
        (b) => b.textContent === text
    );
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');

function pointer(element: Element, type: string, x = 0, y = 0) {
    element.dispatchEvent(
        new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })
    );
}

/** A touch that lasts `ms`, then the click that ends it. */
function press(element: Element, ms: number) {
    act(() => {
        pointer(element, "pointerdown");
        vi.advanceTimersByTime(ms);
        pointer(element, "pointerup");
        (element as HTMLElement).click();
    });
}
const longPress = (element: Element) => press(element, LONG_PRESS_MS);
const tap = (element: Element) => press(element, 50);

function send(event: BackendEventName, params: unknown) {
    act(() => listeners.get(event)?.forEach((listener) => listener(params)));
}

/** A download ends: the backend says so, and the download strip takes it. */
async function downloadEnded(change: object) {
    takeDownloads.mockResolvedValueOnce([change]);
    await act(async () => listeners.get("downloadsEnded")?.forEach((listener) => listener({})));
}

describe("selecting", () => {
    test("a long press selects the book and shows the selection bar with Delete, and opens nothing", () => {
        longPress(row("book-1"));

        expect(selected("book-1")).toBe(true);
        expect(selected("book-2")).toBe(false);
        expect(button("Delete")).not.toBeNull();
        expect(button("Open navigation drawer")).toBeNull();
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: true });
        expect(openBook).not.toHaveBeenCalled();
    });

    test("a short tap opens the book and selects nothing", () => {
        tap(row("book-1"));

        expect(selected("book-1")).toBe(false);
        expect(openBook).toHaveBeenCalledWith({ bookId: "book-1", shelfIds: [] });
        expect(setHandlesBack).not.toHaveBeenCalledWith({ handles: true });
    });

    test("the list tells the backend that nothing is selected when it appears", () => {
        expect(setHandlesBack).toHaveBeenCalledExactlyOnceWith({ handles: false });
    });

    test("a touch that moves is a scroll, not a long press", () => {
        act(() => {
            pointer(row("book-1"), "pointerdown", 0, 0);
            pointer(row("book-1"), "pointermove", 0, 40);
            vi.advanceTimersByTime(LONG_PRESS_MS);
        });

        expect(selected("book-1")).toBe(false);
    });

    test("while selecting, a tap adds or removes a book, and Delete shows only while one book is selected", () => {
        longPress(row("book-1"));

        tap(row("book-2"));
        expect(selected("book-2")).toBe(true);
        expect(button("Delete")).toBeNull();
        expect(openBook).not.toHaveBeenCalled();

        tap(row("book-1"));
        expect(selected("book-1")).toBe(false);
        expect(button("Delete")).not.toBeNull();
    });

    test("removing the last selected book ends the selection", () => {
        longPress(row("book-1"));
        tap(row("book-1"));

        expect(selected("book-1")).toBe(false);
        expect(button("Open navigation drawer")).not.toBeNull();
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: false });
    });

    test("a long press on another book while selecting adds it", () => {
        longPress(row("book-1"));
        longPress(row("book-2"));

        expect(selected("book-1")).toBe(true);
        expect(selected("book-2")).toBe(true);
    });

    test("a tap outside the rows leaves the selection, as in the existing Bloom Reader", () => {
        longPress(row("book-1"));
        act(() => container.firstElementChild!.dispatchEvent(new MouseEvent("click", { bubbles: true })));

        expect(selected("book-1")).toBe(true);
        expect(button("Delete")).not.toBeNull();
    });

    test.each([
        ["the bar's back arrow", () => act(() => button("Close")!.click())],
        ["Android's Back button", () => send("backPressed", {})],
    ])("%s ends the selection", (_, endIt) => {
        longPress(row("book-1"));
        endIt();

        expect(selected("book-1")).toBe(false);
        expect(button("Delete")).toBeNull();
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: false });
    });

    test("a long press ends the highlight of the book that arrived last", async () => {
        await downloadEnded({
            added: spider,
            downloads: { titles: [], progress: 0 },
        });
        const highlighted = () =>
            getComputedStyle(row("book-2").firstElementChild!).backgroundColor ===
            Color.newBookHighlight;
        expect(highlighted()).toBe(true);

        longPress(row("book-1"));
        expect(highlighted()).toBe(false);
    });
});

describe("deleting", () => {
    function openDeleteDialog() {
        longPress(row("book-1"));
        act(() => button("Delete")!.click());
    }

    test("Delete asks \"Delete from device?\" about the selected book", () => {
        openDeleteDialog();

        expect(dialog()!.textContent).toContain("Delete from device?");
        expect(dialog()!.textContent).toContain(
            "The Moon and the Cap will disappear from your device."
        );
        expect(textButton("Delete now")).toBeDefined();
        expect(textButton("Cancel")).toBeDefined();
    });

    test("\"Delete now\" deletes the book and ends the selection", () => {
        openDeleteDialog();
        act(() => textButton("Delete now")!.click());

        expect(deleteBook).toHaveBeenCalledExactlyOnceWith({ bookId: "book-1" });
        expect(dialog()).toBeNull();
        expect(selected("book-1")).toBe(false);
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: false });
    });

    test("Cancel deletes nothing and leaves the book selected", () => {
        openDeleteDialog();
        act(() => textButton("Cancel")!.click());

        expect(deleteBook).not.toHaveBeenCalled();
        expect(dialog()).toBeNull();
        expect(selected("book-1")).toBe(true);
    });

    test("Android's Back button closes the dialog first, then ends the selection", () => {
        openDeleteDialog();

        send("backPressed", {});
        expect(dialog()).toBeNull();
        expect(selected("book-1")).toBe(true);

        send("backPressed", {});
        expect(selected("book-1")).toBe(false);
        expect(deleteBook).not.toHaveBeenCalled();
    });
});
