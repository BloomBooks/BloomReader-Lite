import type { BackendEventName } from "bloom-reader-shared/bridge/contract";
import type { BookCollection } from "bloom-reader-shared/models/BookCollection";
import type { Book, Shelf } from "bloom-reader-shared/models/BookOrShelf";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { androidAppVersion } from "../../api/androidAppVersion";
import { englishMessages } from "../../l10n/messages";
import { BookList } from "./BookList";
import { LONG_PRESS_MS } from "./useLongPress";

const { listeners, takeDownloads, getBookCollection, setHandlesBack, deleteShelf, deleteBook, openBook, takeBookToReopen } =
    vi.hoisted(() => ({
        takeDownloads: vi.fn(async (): Promise<object[]> => []),
        listeners: new Map<string, Set<(params: unknown) => void>>(),
        getBookCollection: vi.fn(),
        setHandlesBack: vi.fn(async (_params: { handles: boolean }) => {}),
        deleteShelf: vi.fn(async (_params: { shelfId: string }) => {}),
        deleteBook: vi.fn(async (_params: { bookId: string }) => {}),
        openBook: vi.fn(() => new Promise(() => {})),
        takeBookToReopen: vi.fn(async () => ({ bookId: null as string | null, shelfIds: [] as string[] })),
    }));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            getAppVersion: async () => androidAppVersion("1.0.0"),
            getBookCollection,
            getThumbnail: async () => ({ url: "data:image/png;base64,A" }),
            openBook,
            setHandlesBack,
            setDownloadStripShown: async () => {},
            takeDownloads,
            deleteShelf,
            deleteBook,
            takeArrivals: async () => [],
            bookClosed: async () => {},
            getOldBloomFolder: async () => ({
                exists: false,
                hasAccess: false,
                chosenInPicker: false,
                neededForStatsId: false,
            }),
            takeBookToReopen,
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

function book(id: string, title: string, tags: string[] = []): Book {
    return {
        id,
        title,
        allTitles: {},
        features: [],
        hasThumbnail: false,
        modifiedAt: 1,
        tags,
    };
}
function shelf(id: string, label: string, color: string, tags: string[] = []): Shelf {
    return { id, label: [{ en: label }], name: id, color, tags };
}

// Animals holds Elephant and the shelf Birds, which holds Owl. Empty holds nothing.
const collection: BookCollection = {
    books: [
        book("book-moon", "The Moon and the Cap"),
        book("book-zebra", "Zebra"),
        book("book-elephant", "Elephant", ["bookshelf:animals"]),
        book("book-owl", "Owl", ["bookshelf:birds"]),
    ],
    shelves: [
        shelf("animals", "Animals", "ffcc00"),
        shelf("birds", "Birds", "1d4f91", ["bookshelf:animals"]),
        shelf("empty", "Empty", "nonsense"),
    ],
};

let container: HTMLDivElement;
let root: Root;

async function showBookList() {
    await act(async () =>
        root.render(
            <IntlProvider locale="en" messages={englishMessages}>
                <BookList />
            </IntlProvider>
        )
    );
}

beforeEach(async () => {
    listeners.clear();
    getBookCollection.mockResolvedValue(collection);
    setHandlesBack.mockClear();
    deleteShelf.mockClear();
    deleteBook.mockClear();
    openBook.mockClear();
    vi.stubGlobal("Audio", vi.fn(function () {
        return { play: async () => {} };
    }));
    vi.stubGlobal("scrollTo", vi.fn());
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await showBookList();
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

/** The names in the rows, in order. */
const rowNames = () =>
    [...container.querySelectorAll("[data-item-key]")].map((r) => r.textContent);
const shelfRow = (shelfId: string) =>
    container.querySelector(`[data-item-key="shelf:${shelfId}"]`)!;
const appBar = () => container.querySelector<HTMLElement>('[data-testid="shelf-app-bar"]');
const button = (label: string) =>
    document.querySelector<HTMLElement>(`button[aria-label="${label}"]`);
const textButton = (text: string) =>
    [...document.querySelectorAll<HTMLElement>("button")].find(
        (b) => b.textContent === text
    );
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');

function press(element: Element, ms: number) {
    act(() => {
        element.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
        vi.advanceTimersByTime(ms);
        element.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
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

describe("the top level", () => {
    test("lists the shelves that are on no shelf among the books, sorted together, with each shelf's colour", () => {
        expect(rowNames()).toEqual(["Animals", "Empty", "The Moon and the Cap", "Zebra"]);
        const icon = shelfRow("animals").querySelector<HTMLElement>('[data-testid="shelf-icon"]')!;
        expect(icon.style.backgroundColor).toBe("rgba(255, 204, 0, 1)");
    });

    test("tells the backend that no shelf is open", () => {
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: false });
    });
});

describe("opening a shelf", () => {
    test("shows its app bar in the shelf's colour, with its name, and lists what is on it", () => {
        tap(shelfRow("animals"));

        expect(appBar()!.style.backgroundColor).toBe("rgba(255, 204, 0, 1)");
        expect(appBar()!.textContent).toContain("Animals");
        // Red is 255, so the existing Bloom Reader's rule picks black.
        expect(getComputedStyle(appBar()!).color).toBe("black");
        expect(button("Open navigation drawer")).toBeNull();
        expect(rowNames()).toEqual(["Birds", "Elephant"]);
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: true });
    });

    test("opens a shelf inside it, and Back goes to its parent shelf, then to the top level", () => {
        tap(shelfRow("animals"));
        tap(shelfRow("birds"));
        expect(appBar()!.textContent).toContain("Birds");
        expect(getComputedStyle(appBar()!).color).toBe("white");
        expect(rowNames()).toEqual(["Owl"]);

        send("backPressed", {});
        expect(appBar()!.textContent).toContain("Animals");
        expect(rowNames()).toEqual(["Birds", "Elephant"]);

        send("backPressed", {});
        expect(appBar()).toBeNull();
        expect(rowNames()).toEqual(["Animals", "Empty", "The Moon and the Cap", "Zebra"]);
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: false });
    });

    test("Back shows each parent scrolled as it was when the shelf inside it opened", () => {
        const scrollTo = window.scrollTo as ReturnType<typeof vi.fn>;
        vi.stubGlobal("scrollY", 300);
        tap(shelfRow("animals"));
        vi.stubGlobal("scrollY", 120);
        tap(shelfRow("birds"));
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 0 });

        send("backPressed", {});
        expect(rowNames()).toEqual(["Birds", "Elephant"]);
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 120 });

        send("backPressed", {});
        expect(rowNames()).toEqual(["Animals", "Empty", "The Moon and the Cap", "Zebra"]);
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 300 });
    });

    test("the navigation drawer is in the page only at the top level with nothing selected, so a swipe from the edge cannot open it on a shelf or during a selection", () => {
        // SwipeableDrawer's strip along the edge, which a swipe opens the drawer from.
        const swipeArea = () => document.querySelector('[class*="SwipeArea"]');
        expect(swipeArea()).not.toBeNull();

        tap(shelfRow("animals"));
        expect(swipeArea()).toBeNull();

        act(() => button("Navigate up")!.click());
        expect(swipeArea()).not.toBeNull();
        longPress(shelfRow("animals"));
        expect(swipeArea()).toBeNull();
    });

    test("the app bar's up arrow goes to the parent", () => {
        tap(shelfRow("animals"));
        act(() => button("Navigate up")!.click());
        expect(appBar()).toBeNull();
        expect(rowNames()).toEqual(["Animals", "Empty", "The Moon and the Cap", "Zebra"]);
    });

    test("a shelf whose colour cannot be read gets the usual bar colour and an empty list", () => {
        tap(shelfRow("empty"));
        expect(appBar()!.style.backgroundColor).toBe("#4E4E4E");
        expect(rowNames()).toEqual([]);
    });

    test("a book on a shelf opens", () => {
        tap(shelfRow("animals"));
        tap(container.querySelector('[data-item-key="book:book-elephant"]')!);
        expect(openBook).toHaveBeenCalledWith({ bookId: "book-elephant", shelfIds: ["animals"] });
    });

    test("a book read from a shelf goes back to that shelf, and Back then goes to its parent", async () => {
        tap(shelfRow("animals"));
        tap(shelfRow("birds"));
        openBook.mockResolvedValueOnce({ url: "file:///cache/owl/Owl.htm" } as never);
        vi.useRealTimers();
        await act(async () => container.querySelector<HTMLElement>('[data-item-key="book:book-owl"]')!.click());
        expect(document.querySelector("iframe")).not.toBeNull();

        send("backPressed", {});
        expect(document.querySelector("iframe")).toBeNull();
        expect(appBar()!.textContent).toContain("Birds");
        send("backPressed", {});
        expect(appBar()!.textContent).toContain("Animals");
    });

    test.each([
        ["the collection is there first", false],
        ["the collection comes after the book opens", true],
    ])(
        "a book reopened after its shelves were open goes back to them, as Android recreates the existing Bloom Reader's shelf screens, when %s",
        async (_, late) => {
            takeBookToReopen.mockResolvedValueOnce({ bookId: "book-owl", shelfIds: ["animals", "birds"] });
            openBook.mockResolvedValueOnce({ url: "file:///cache/owl/Owl.htm" } as never);
            if (late) getBookCollection.mockResolvedValueOnce({ books: [], shelves: [] });
            vi.useRealTimers();
            act(() => root.unmount());
            root = createRoot(container);
            await showBookList();
            await act(async () => {});
            expect(openBook).toHaveBeenCalledExactlyOnceWith({ bookId: "book-owl", shelfIds: ["animals", "birds"] });
            expect(document.querySelector("iframe")).not.toBeNull();
            if (late) send("collectionChanged", collection);

            send("backPressed", {});
            expect(document.querySelector("iframe")).toBeNull();
            expect(appBar()!.textContent).toContain("Birds");
            send("backPressed", {});
            expect(appBar()!.textContent).toContain("Animals");
        }
    );

    test("a book reopened over a shelf that has gone comes back over the top level, whose Back leaves the app", async () => {
        takeBookToReopen.mockResolvedValueOnce({ bookId: "book-owl", shelfIds: ["gone"] });
        openBook.mockResolvedValueOnce({ url: "file:///cache/owl/Owl.htm" } as never);
        vi.useRealTimers();
        act(() => root.unmount());
        root = createRoot(container);
        await showBookList();
        await act(async () => {});
        expect(document.querySelector("iframe")).not.toBeNull();

        send("backPressed", {});
        expect(document.querySelector("iframe")).toBeNull();
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: false });
    });
});

describe("deleting a shelf", () => {
    test("a long press selects a shelf, and Delete asks about it and everything in it", () => {
        longPress(shelfRow("animals"));
        act(() => button("Delete")!.click());

        // Animals, Birds, Elephant and Owl.
        expect(dialog()!.textContent).toContain(
            "All 4 books and shelves in the Animals bookshelf will disappear from your device."
        );
        act(() => textButton("Delete now")!.click());
        expect(deleteShelf).toHaveBeenCalledExactlyOnceWith({ shelfId: "animals" });
        expect(deleteBook).not.toHaveBeenCalled();
        expect(dialog()).toBeNull();
    });

    test("an empty shelf gets the message for an empty shelf", () => {
        longPress(shelfRow("empty"));
        act(() => button("Delete")!.click());
        expect(dialog()!.textContent).toContain(
            "The Empty bookshelf will disappear from your device."
        );
    });

    test("Back while the shelf is selected ends the selection, not the shelf", () => {
        tap(shelfRow("animals"));
        longPress(shelfRow("birds"));
        send("backPressed", {});
        expect(button("Delete")).toBeNull();
        expect(appBar()!.textContent).toContain("Animals");
    });
});

test("a shelf is named in the device's language, though the UI shows another, and its row prefers its file's title", async () => {
    vi.stubGlobal("navigator", { ...navigator, language: "de-DE" });
    getBookCollection.mockResolvedValue({
        books: [],
        shelves: [
            { id: "tiere", label: [{ en: "Animals" }, { de: "Tiere" }], name: "tiere", color: "ffcc00", tags: [] },
            { id: "t", label: [{ de: "Etikett" }], name: "t", title: "Titel", color: "ffcc00", tags: [] },
        ],
    });
    vi.useRealTimers();
    act(() => root.unmount());
    root = createRoot(container);
    await showBookList();
    vi.useFakeTimers();

    expect(rowNames()).toEqual(["Tiere", "Titel"]);
    tap(shelfRow("t"));
    // As in the existing Bloom Reader, the shelf screen shows the label name, not the title.
    expect(appBar()!.textContent).toContain("Etikett");
});

test("a shelf that is downloaded is highlighted", async () => {
    await downloadEnded({
        added: shelf("animals", "Animals", "ffcc00"),
        downloads: { titles: [], progress: 0 },
    });
    const row = shelfRow("animals").firstElementChild!;
    expect(getComputedStyle(row).backgroundColor).toBe("#80D8FF");
});

test("a book downloaded onto a shelf scrolls into view when that shelf is opened", async () => {
    await downloadEnded({
        added: book("book-elephant", "Elephant", ["bookshelf:animals"]),
        downloads: { titles: [], progress: 0 },
    });
    const scrollTo = window.scrollTo as ReturnType<typeof vi.fn>;
    expect(scrollTo).not.toHaveBeenCalled();

    tap(shelfRow("animals"));

    // Opening the shelf scrolls to the top, then to the book's row.
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: "smooth" }));
    scrollTo.mockClear();
    tap(container.querySelector('[data-item-key="shelf:birds"]')!);
    expect(scrollTo).not.toHaveBeenCalledWith(expect.objectContaining({ behavior: "smooth" }));
});
