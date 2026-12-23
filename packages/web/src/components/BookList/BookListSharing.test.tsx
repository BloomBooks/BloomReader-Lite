import type { BackendEventName, MethodResult } from "bloom-reader-shared/bridge/contract";
import type { Book, Shelf } from "bloom-reader-shared/models/BookOrShelf";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { androidAppVersion } from "../../api/androidAppVersion";
import { englishMessages } from "../../l10n/messages";
import { BookList } from "./BookList";
import { LONG_PRESS_MS } from "./useLongPress";

type BundleParams = { bookIds: string[]; shelfIds: string[]; dialogTitle: string };

const { listeners, setHandlesBack, shareBook, shareBundle, cancelShareBundle, showMessage, showProblem, appVersion } = vi.hoisted(
    () => ({
        listeners: new Map<string, Set<(params: unknown) => void>>(),
        setHandlesBack: vi.fn(async (_params: { handles: boolean }) => {}),
        shareBook: vi.fn(async (_params: { bookId: string; dialogTitle: string }) => {}),
        shareBundle: vi.fn(
            (_params: BundleParams): Promise<{ cancelled: boolean }> => new Promise(() => {})
        ),
        cancelShareBundle: vi.fn(async () => {}),
        showMessage: vi.fn((_text: string) => {}),
        showProblem: vi.fn((_text: string, _title?: string) => {}),
        appVersion: vi.fn<() => MethodResult<"getAppVersion">>(),
    })
);
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            getAppVersion: async () => appVersion(),
            getBookCollection: async () => ({ books: [moon, elephant, owl], shelves: [animals, birds] }),
            getThumbnail: async () => ({ url: "data:image/png;base64,A" }),
            setHandlesBack,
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
            getSdCardOffer: async () => ({ offer: false }),
            getStatsId: async () => ({ statsId: null }),
            shareBook,
            shareBundle,
            cancelShareBundle,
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
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function book(id: string, title: string, tags: string[] = []): Book {
    return { id, title, allTitles: {}, features: [], hasThumbnail: false, modifiedAt: 1, tags };
}
function shelf(id: string, tags: string[] = []): Shelf {
    return { id, label: [{ en: id }], name: id, color: "ffcc00", tags };
}
// The Moon is at the top level, with the shelf animals, which holds Elephant and the shelf birds, which holds Owl.
const moon = book("book-moon", "The Moon and the Cap");
const elephant = book("book-elephant", "Elephant", ["bookshelf:animals"]);
const owl = book("book-owl", "Owl", ["bookshelf:birds"]);
const animals = shelf("animals");
const birds = shelf("birds", ["bookshelf:animals"]);

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
    listeners.clear();
    [setHandlesBack, shareBook, shareBundle, cancelShareBundle, showMessage, showProblem].forEach((fn) => fn.mockClear());
    appVersion.mockReturnValue(androidAppVersion("1.0.0"));
    vi.stubGlobal("scrollTo", vi.fn());
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await showBookList();
    vi.useFakeTimers();
});

const showBookList = () =>
    act(async () =>
        root.render(
            <IntlProvider locale="en" messages={englishMessages}>
                <BookList />
            </IntlProvider>
        )
    );

afterEach(() => {
    vi.useRealTimers();
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

const row = (key: string) => container.querySelector(`[data-item-key="${key}"]`)!;
const button = (label: string) => document.querySelector<HTMLElement>(`button[aria-label="${label}"]`);
const textButton = (text: string) =>
    [...document.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === text);
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');

function pointer(element: Element, type: string) {
    element.dispatchEvent(new MouseEvent(type, { bubbles: true }));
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
const click = (element: HTMLElement) => act(() => element.click());

function send(event: BackendEventName, params: unknown) {
    act(() => listeners.get(event)?.forEach((listener) => listener(params)));
}

/** Lets the promises that the list is waiting for settle. */
async function settle() {
    await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
    });
}

test("a backend that cannot share books offers no Share, and still offers Delete", async () => {
    act(() => root.unmount());
    root = createRoot(container);
    appVersion.mockReturnValue({ version: "1.0.0", features: [] });
    await showBookList();
    longPress(row("book:book-moon"));
    expect(button("Share")).toBeNull();
    expect(button("Delete")).not.toBeNull();
});

describe("sharing", () => {
    test("the selection bar offers Share for a book, a shelf and several items", () => {
        longPress(row("book:book-moon"));
        expect(button("Share")).not.toBeNull();
        tap(row("shelf:animals"));
        expect(button("Share")).not.toBeNull();
        tap(row("book:book-moon"));
        expect(button("Share")).not.toBeNull();
    });

    test("Share with one book selected shares the book, titled with its name, and ends the selection", () => {
        longPress(row("book:book-moon"));
        click(button("Share")!);

        expect(shareBook.mock.calls).toEqual([
            [{ bookId: "book-moon", dialogTitle: "Share The Moon and the Cap" }],
        ]);
        expect(shareBundle).not.toHaveBeenCalled();
        expect(button("Share")).toBeNull();
        expect(dialog()).toBeNull();
    });

    test("Share with a shelf selected bundles the shelf and everything on it, with a dialog until it is shared", async () => {
        let finish: (result: { cancelled: boolean }) => void = () => {};
        shareBundle.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
        longPress(row("shelf:animals"));
        click(button("Share")!);

        expect(shareBundle.mock.calls).toEqual([
            [{ bookIds: ["book-elephant", "book-owl"], shelfIds: ["animals", "birds"], dialogTitle: "Share Books via" }],
        ]);
        expect(shareBook).not.toHaveBeenCalled();
        expect(button("Share")).toBeNull();
        expect(textButton("Cancel")).toBeDefined();
        // So that Back cancels it.
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: true });

        act(() => finish({ cancelled: false }));
        await settle();
        expect(textButton("Cancel")).toBeUndefined();
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: false });
        expect(showMessage).not.toHaveBeenCalled();
    });

    test("Share with several items selected bundles each book, and each shelf with what is on it", () => {
        longPress(row("book:book-moon"));
        tap(row("shelf:animals"));
        click(button("Share")!);

        expect(shareBundle.mock.calls).toEqual([
            [
                {
                    bookIds: ["book-moon", "book-elephant", "book-owl"],
                    shelfIds: ["animals", "birds"],
                    dialogTitle: "Share Books via",
                },
            ],
        ]);
    });

    test("the dialog's Cancel stops the bundle and closes the dialog", () => {
        longPress(row("shelf:animals"));
        click(button("Share")!);
        click(textButton("Cancel")!);

        expect(cancelShareBundle).toHaveBeenCalledOnce();
        expect(textButton("Cancel")).toBeUndefined();
    });

    test("Android's Back button stops the bundle and closes the dialog", () => {
        longPress(row("shelf:animals"));
        click(button("Share")!);
        send("backPressed", {});

        expect(cancelShareBundle).toHaveBeenCalledOnce();
        expect(textButton("Cancel")).toBeUndefined();
    });

    test("a bundle that cannot be written closes the dialog with the existing Bloom Reader's message", async () => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        shareBundle.mockRejectedValueOnce(new Error("unreadable"));
        longPress(row("shelf:animals"));
        click(button("Share")!);
        await settle();

        expect(showMessage.mock.calls).toEqual([["Failed to share books"]]);
        expect(textButton("Cancel")).toBeUndefined();
        // A request that timed out would leave the backend writing.
        expect(cancelShareBundle).toHaveBeenCalledOnce();
    });

    test("a cancelled bundle that ends late does not close the dialog of the next one", async () => {
        let finishFirst: (result: { cancelled: boolean }) => void = () => {};
        shareBundle.mockImplementationOnce(() => new Promise((resolve) => (finishFirst = resolve)));
        longPress(row("shelf:animals"));
        click(button("Share")!);
        click(textButton("Cancel")!);
        longPress(row("shelf:animals"));
        click(button("Share")!);

        act(() => finishFirst({ cancelled: true }));
        await settle();
        expect(textButton("Cancel")).toBeDefined();
    });

    test("a cancelled bundle whose request fails late neither stops the next bundle nor shows a message", async () => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        let failFirst: (error: Error) => void = () => {};
        shareBundle.mockImplementationOnce(() => new Promise((_, reject) => (failFirst = reject)));
        longPress(row("shelf:animals"));
        click(button("Share")!);
        click(textButton("Cancel")!);
        longPress(row("shelf:animals"));
        click(button("Share")!);

        act(() => failFirst(new Error("timed out")));
        await settle();
        // Only the Cancel of the first bundle stopped anything.
        expect(cancelShareBundle).toHaveBeenCalledOnce();
        expect(showMessage).not.toHaveBeenCalled();
        expect(textButton("Cancel")).toBeDefined();
    });
});
