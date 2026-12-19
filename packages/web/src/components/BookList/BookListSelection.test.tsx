import type { BackendEventName } from "bloom-reader-shared/dist/bridge/contract";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import type { Book } from "bloom-reader-shared/dist/models/BookOrShelf";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { englishMessages } from "../../l10n/messages";
import { BookList } from "./BookList";
import { LONG_PRESS_MS } from "./useLongPress";

const { listeners, setSelecting, deleteBook, openBook } = vi.hoisted(() => ({
    listeners: new Map<string, Set<(params: unknown) => void>>(),
    setSelecting: vi.fn(async (_params: { selecting: boolean }) => {}),
    deleteBook: vi.fn(async (_params: { bookId: string }) => {}),
    openBook: vi.fn(() => new Promise(() => {})),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            getBookCollection: async () => ({ books: [moon, spider], shelves: [] }),
            getDownloads: async () => ({ titles: [], progress: 0 }),
            getThumbnail: async () => ({ url: "data:image/png;base64,A" }),
            showToast: async () => {},
            openBook,
            setSelecting,
            deleteBook,
            setShelfOpen: async () => {},
            importReceivedFile: async () => ({ outcome: "none" }),
            takeFirstRunOffer: async () => ({ offer: false }),
            takeArrivedBook: async () => ({ outcome: "none" }),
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
    setSelecting.mockClear();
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

describe("selecting", () => {
    test("a long press selects the book and shows the selection bar with Delete, and opens nothing", () => {
        longPress(row("book-1"));

        expect(selected("book-1")).toBe(true);
        expect(selected("book-2")).toBe(false);
        expect(button("Delete")).not.toBeNull();
        expect(button("Open navigation drawer")).toBeNull();
        expect(setSelecting).toHaveBeenLastCalledWith({ selecting: true });
        expect(openBook).not.toHaveBeenCalled();
    });

    test("a short tap opens the book and selects nothing", () => {
        tap(row("book-1"));

        expect(selected("book-1")).toBe(false);
        expect(openBook).toHaveBeenCalledWith({ bookId: "book-1" });
        expect(setSelecting).not.toHaveBeenCalledWith({ selecting: true });
    });

    test("the list tells the backend that nothing is selected when it appears", () => {
        expect(setSelecting).toHaveBeenCalledExactlyOnceWith({ selecting: false });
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
        expect(setSelecting).toHaveBeenLastCalledWith({ selecting: false });
    });

    test("a long press on another book while selecting adds it", () => {
        longPress(row("book-1"));
        longPress(row("book-2"));

        expect(selected("book-1")).toBe(true);
        expect(selected("book-2")).toBe(true);
    });

    test.each([
        ["a tap outside the rows", () => act(() => container.firstElementChild!.dispatchEvent(new MouseEvent("click", { bubbles: true })))],
        ["the bar's back arrow", () => act(() => button("Close")!.click())],
        ["Android's Back button", () => send("endSelection", {})],
    ])("%s ends the selection", (_, endIt) => {
        longPress(row("book-1"));
        endIt();

        expect(selected("book-1")).toBe(false);
        expect(button("Delete")).toBeNull();
        expect(setSelecting).toHaveBeenLastCalledWith({ selecting: false });
    });

    test("a long press ends the highlight of the book that arrived last", () => {
        send("downloadDone", {
            item: spider,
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
        expect(setSelecting).toHaveBeenLastCalledWith({ selecting: false });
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

        send("endSelection", {});
        expect(dialog()).toBeNull();
        expect(selected("book-1")).toBe(true);

        send("endSelection", {});
        expect(selected("book-1")).toBe(false);
        expect(deleteBook).not.toHaveBeenCalled();
    });
});
