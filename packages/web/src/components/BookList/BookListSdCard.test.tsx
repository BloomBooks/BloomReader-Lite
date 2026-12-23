import type { BackendEventName } from "bloom-reader-shared/bridge/contract";
import type { Book, Shelf } from "bloom-reader-shared/models/BookOrShelf";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { androidAppVersion } from "../../api/androidAppVersion";
import { englishMessages } from "../../l10n/messages";
import { BookList } from "./BookList";
import { LONG_PRESS_MS } from "./useLongPress";

const { listeners, getSdCardOffer, showBooksOnSdCard } = vi.hoisted(() => ({
    listeners: new Map<string, Set<(params: unknown) => void>>(),
    getSdCardOffer: vi.fn(async () => ({ offer: true })),
    showBooksOnSdCard: vi.fn(async () => ({ offer: false })),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            getAppVersion: async () => androidAppVersion("1.0.0"),
            getBookCollection: async () => ({ books: [moon, sdBook, owl], shelves: [birds, sdShelf] }),
            getThumbnail: async () => ({ url: "data:image/png;base64,A" }),
            setHandlesBack: async () => {},
            setDownloadStripShown: async () => {},
            takeDownloads: async () => [],
            takeArrivals: async () => [],
            getOldBloomFolder: async () => ({
                exists: false,
                hasAccess: false,
                chosenInPicker: false,
                neededForStatsId: false,
            }),
            takeBookToReopen: async () => ({ bookId: null, shelfIds: [] }),
            getStatsId: async () => ({ statsId: null }),
            getSdCardOffer,
            showBooksOnSdCard,
        },
        on: (event: string, listener: (params: unknown) => void) => {
            const set = listeners.get(event) ?? new Set();
            listeners.set(event, set.add(listener));
            return () => set.delete(listener);
        },
    }),
}));

// Tells React that act() wraps each update here, as in a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function book(id: string, title: string, readInPlace?: boolean): Book {
    return { id, title, allTitles: {}, features: [], hasThumbnail: false, modifiedAt: 1, tags: [], readInPlace };
}
function shelf(id: string, readInPlace?: boolean): Shelf {
    return { id, label: [{ en: id }], name: id, color: "blue", tags: [], readInPlace };
}
const moon = book("book-1", "The Moon and the Cap");
const sdBook = book("book-2", "Spider", true);
const owl = { ...book("book-3", "Owl"), tags: ["bookshelf:birds"] };
const birds = shelf("birds");
const sdShelf = shelf("trees", true);

let container: HTMLDivElement;
let root: Root;

async function render() {
    await act(async () =>
        root.render(
            <IntlProvider locale="en" messages={englishMessages}>
                <BookList />
            </IntlProvider>
        )
    );
}

beforeEach(() => {
    listeners.clear();
    getSdCardOffer.mockReset().mockResolvedValue({ offer: true });
    showBooksOnSdCard.mockReset().mockResolvedValue({ offer: false });
    vi.stubGlobal("Audio", vi.fn(function () {
        return { play: async () => {} };
    }));
    vi.stubGlobal("scrollTo", vi.fn());
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    vi.useRealTimers();
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

const sdRow = () =>
    [...container.querySelectorAll<HTMLElement>('[role="button"]')].find(
        (e) => e.textContent === "Show Books on SD Card"
    );
const rows = () => [...container.querySelectorAll<HTMLElement>('[role="button"], [data-item-key]')];
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const textButton = (text: string) =>
    [...document.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === text);
const deleteButton = () => document.querySelector<HTMLElement>('button[aria-label="Delete"]');

function send(event: BackendEventName, params: unknown) {
    act(() => listeners.get(event)?.forEach((listener) => listener(params)));
}

function longPress(element: Element) {
    vi.useFakeTimers();
    act(() => {
        element.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
        vi.advanceTimersByTime(LONG_PRESS_MS);
        element.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
        (element as HTMLElement).click();
    });
    vi.useRealTimers();
}

test("while the backend offers it, the list starts with the existing Bloom Reader's 'Show Books on SD Card' row", async () => {
    await render();
    expect(rows()[0]).toBe(sdRow());
});

test.each(["Enter", " "])("the row takes the keyboard's focus, and %j shows the dialog", async (key) => {
    await render();
    act(() => sdRow()!.focus());
    expect(document.activeElement).toBe(sdRow());
    act(() => {
        sdRow()!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    });
    expect(dialog()!.textContent).toContain("Show Books on SD Card");
});

test("without the offer, there is no such row", async () => {
    getSdCardOffer.mockResolvedValue({ offer: false });
    await render();
    expect(sdRow()).toBeUndefined();
});

test("a tap shows the dialog, and OK asks the backend for the card's books; the row goes once the app may read them", async () => {
    await render();
    act(() => sdRow()!.click());
    expect(dialog()!.textContent).toContain("Show Books on SD Card");
    expect(dialog()!.textContent).toContain("Touch the button that looks like this:");
    expect(dialog()!.querySelector("[data-testid=use-this-folder]")).not.toBeNull();
    expect(showBooksOnSdCard).not.toHaveBeenCalled();

    await act(async () => textButton("OK")!.click());
    expect(showBooksOnSdCard).toHaveBeenCalledOnce();
    expect(sdRow()).toBeUndefined();
});

test("closing the dialog with Back also asks for the books, and the row stays while the backend still offers it", async () => {
    showBooksOnSdCard.mockResolvedValue({ offer: true });
    await render();
    act(() => sdRow()!.click());
    await act(async () => send("backPressed", {}));
    expect(showBooksOnSdCard).toHaveBeenCalledOnce();
    expect(sdRow()).not.toBeUndefined();
});

test("the row is at the top level only, not on a shelf", async () => {
    await render();
    act(() => container.querySelector<HTMLElement>('[data-item-key="shelf:birds"]')!.click());
    expect(container.querySelector('[data-item-key="book:book-3"]')).not.toBeNull();
    expect(sdRow()).toBeUndefined();
});

test.each([
    ["book on the SD card", "book:book-2", false],
    ["shelf on the SD card", "shelf:trees", false],
    ["book in the app's folder", "book:book-1", true],
])("a selected %s offers Delete: %s", async (_case, key, offered) => {
    getSdCardOffer.mockResolvedValue({ offer: false });
    await render();
    longPress(container.querySelector(`[data-item-key="${key}"]`)!);
    expect(deleteButton() !== null).toBe(offered);
});
