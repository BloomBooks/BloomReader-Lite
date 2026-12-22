import type { BackendEventName, LostBooks } from "bloom-reader-shared/dist/bridge/contract";
import type { Book } from "bloom-reader-shared/dist/models/BookOrShelf";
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
    setHandlesBack,
    getOldBloomFolder,
    takeFirstRunOffer,
    importLostBooks,
    takeArrivals,
    takeStatsFolderRequest,
    getStatsId,
} = vi.hoisted(() => ({
    listeners: new Map<string, Set<(params: unknown) => void>>(),
    setHandlesBack: vi.fn(async (_params: { handles: boolean }) => {}),
    showMessage: vi.fn((_text: string) => {}),
    showProblem: vi.fn((_text: string, _title?: string) => {}),
    getOldBloomFolder: vi.fn(),
    takeFirstRunOffer: vi.fn(),
    importLostBooks: vi.fn(async (_params: { pickFolder: boolean }): Promise<LostBooks> => ({ outcome: "cancelled" })),
    takeArrivals: vi.fn(),
    takeStatsFolderRequest: vi.fn(),
    getStatsId: vi.fn(async () => ({ statsId: null })),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            getBookCollection: async () => ({ books: [], shelves: [] }),
            setHandlesBack,
            setDownloadStripShown: async () => {},
            getAppVersion: async () => androidAppVersion("1.0.0"),
            sendReadingStats: async () => ({ allSent: true }),
            getOldBloomFolder,
            takeFirstRunOffer,
            getSdCardOffer: async () => ({ offer: false }),
            takeStatsFolderRequest,
            getStatsId,
            showsLocationCheck: async () => ({ shown: false }),
            importLostBooks,
            takeArrivals,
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

const moon: Book = {
    id: "book-1",
    title: "The Moon and the Cap",
    allTitles: {},
    features: [],
    hasThumbnail: false,
    modifiedAt: 1,
    tags: [],
};
const play = vi.fn(async () => {});
let container: HTMLDivElement;
let root: Root;

async function showBookList() {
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
}

beforeEach(() => {
    listeners.clear();
    showMessage.mockClear();
    showProblem.mockClear();
    setHandlesBack.mockClear();
    play.mockClear();
    vi.stubGlobal("Audio", vi.fn(function () {
        return { play };
    }));
    vi.stubGlobal("scrollTo", vi.fn());
    getOldBloomFolder.mockReset().mockResolvedValue({ exists: true, hasAccess: false });
    takeFirstRunOffer.mockReset().mockResolvedValue({ offer: false });
    takeStatsFolderRequest.mockReset().mockResolvedValue({ ask: false });
    getStatsId.mockClear();
    importLostBooks.mockReset().mockResolvedValue({ outcome: "cancelled" });
    takeArrivals.mockReset().mockResolvedValue([]);
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

const dialog = () => document.querySelector<HTMLElement>(".MuiDialog-paper");
const button = (label: string) =>
    [...document.querySelectorAll<HTMLElement>(".MuiDialog-paper button")].find((b) => b.textContent === label)!;
const toasts = () => showMessage.mock.calls.map(([text]) => text);

/** Waits for MUI's transitions, which take real time, until the condition holds. */
async function until(condition: () => boolean) {
    for (let i = 0; i < 100 && !condition(); i++)
        await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(condition()).toBe(true);
}

async function chooseInDrawer(label: string) {
    await act(async () =>
        document.querySelector<HTMLElement>('button[aria-label="Open navigation drawer"]')!.click()
    );
    const item = () =>
        [...document.querySelectorAll<HTMLElement>(".MuiListItemButton-root")].find((b) => b.textContent === label);
    await until(() => item() !== undefined);
    await act(async () => item()!.click());
}

async function click(label: string) {
    await act(async () => button(label).click());
}

describe("the first-run offer", () => {
    test("offers to add the books in the Bloom folder, and OK shows the folder picker and highlights the newest book", async () => {
        takeFirstRunOffer.mockResolvedValue({ offer: true });
        importLostBooks.mockResolvedValue({ outcome: "searched", newest: moon, failed: [] });
        await showBookList();

        expect(dialog()?.textContent).toContain("Check for Lost Books");
        expect(dialog()?.querySelector("[data-testid=use-this-folder]")).not.toBeNull();
        expect(dialog()?.textContent).toContain("To find lost books");
        await click("OK");

        expect(importLostBooks.mock.calls).toEqual([[{ pickFolder: true }]]);
        expect(toasts()).toEqual(["The Moon and the Cap added or updated"]);
        expect(play).toHaveBeenCalledOnce();
        await until(() => dialog() === null);
    });

    test("Cancel closes the offer without the folder picker", async () => {
        takeFirstRunOffer.mockResolvedValue({ offer: true });
        await showBookList();
        await click("Cancel");
        await until(() => dialog() === null);
        expect(importLostBooks).not.toHaveBeenCalled();
    });

    test("Android's Back closes the offer without the folder picker", async () => {
        takeFirstRunOffer.mockResolvedValue({ offer: true });
        await showBookList();
        // The host routes Back to the book list only while the list says that something is showing.
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: true });
        await act(async () => listeners.get("backPressed")?.forEach((listener) => listener(undefined)));
        await until(() => dialog() === null);
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: false });
        expect(importLostBooks).not.toHaveBeenCalled();
    });

    test("picking a folder with no books says nothing, as the existing Bloom Reader's Check for Lost Books does", async () => {
        takeFirstRunOffer.mockResolvedValue({ offer: true });
        importLostBooks.mockResolvedValue({ outcome: "searched", failed: [] });
        await showBookList();
        await click("OK");
        expect(toasts()).toEqual([]);
    });

    test("no offer shows when the backend makes none", async () => {
        await showBookList();
        expect(dialog()).toBeNull();
    });
});

describe("books that arrive in the Bloom folder while the app was away", () => {
    test("a loaded list asks for the newest when told, and highlights it with its sound and message", async () => {
        await showBookList();
        takeArrivals.mockResolvedValue([{ outcome: "added", item: moon }]);
        await act(async () =>
            listeners.get("arrivalsWaiting" satisfies BackendEventName)?.forEach((l) => l({}))
        );
        expect(toasts()).toEqual(["The Moon and the Cap added or updated"]);
        expect(play).toHaveBeenCalledOnce();
    });

    test("a list that loads after they arrived asks for the newest as it starts", async () => {
        takeArrivals.mockResolvedValue([{ outcome: "added", item: moon }]);
        await showBookList();
        expect(toasts()).toEqual(["The Moon and the Cap added or updated"]);
    });
});

test.each([
    ["Find lost books", "To find lost books"],
    ["Receive books via USB", "To receive books via USB"],
])("%s: Android's Back on the alert opens the folder picker, as any dismissal does", async (item, text) => {
    await showBookList();
    await chooseInDrawer(item);
    await until(() => dialog()?.textContent?.includes(text) === true);

    await act(async () => listeners.get("backPressed")?.forEach((listener) => listener(undefined)));

    expect(importLostBooks.mock.calls).toEqual([[{ pickFolder: true }]]);
});

describe("Find lost books", () => {
    test("with access to the Bloom folder, searches it at once and says when it found nothing", async () => {
        getOldBloomFolder.mockResolvedValue({ exists: true, hasAccess: true });
        importLostBooks.mockResolvedValue({ outcome: "searched", failed: [] });
        await showBookList();
        await chooseInDrawer("Find lost books");

        expect(importLostBooks.mock.calls).toEqual([[{ pickFolder: false }]]);
        expect(toasts()).toEqual(["No lost books found."]);
        expect(dialog()).toBeNull();
    });

    test("without access, asks for the Bloom folder, then shows the folder picker and highlights the newest book", async () => {
        importLostBooks.mockResolvedValue({ outcome: "searched", newest: moon, failed: [] });
        await showBookList();
        await chooseInDrawer("Find lost books");

        await until(() => dialog() !== null);
        expect(dialog()!.textContent).toContain("Select Bloom directory");
        expect(dialog()!.textContent).toContain("To find lost books");
        expect(dialog()!.querySelector("[data-testid=use-this-folder]")).not.toBeNull();
        await click("OK");

        expect(importLostBooks.mock.calls).toEqual([[{ pickFolder: true }]]);
        expect(toasts()).toEqual(["The Moon and the Cap added or updated"]);
    });

    test("a book that could not be added says so in a dialog, and No lost books found does not show", async () => {
        getOldBloomFolder.mockResolvedValue({ exists: true, hasAccess: true });
        importLostBooks.mockResolvedValue({
            outcome: "searched",
            failed: [{ outcome: "failed", fileName: "Bad.bloompub", problem: "unreadableBook" }],
        });
        await showBookList();
        await chooseInDrawer("Find lost books");
        expect(toasts()).toEqual([]);
        expect(showProblem.mock.calls).toEqual([
            ['Bloom Reader was not able to read the book Bad.bloompub.', "Failed to import book."],
        ]);
    });

    test("a picker closed without a folder says nothing", async () => {
        await showBookList();
        await chooseInDrawer("Find lost books");
        await until(() => dialog() !== null);
        await click("OK");
        expect(toasts()).toEqual([]);
    });
});

describe("Receive books via USB", () => {
    test("with access to the Bloom folder, says that the app is ready", async () => {
        getOldBloomFolder.mockResolvedValue({ exists: true, hasAccess: true });
        await showBookList();
        await chooseInDrawer("Receive books via USB");

        await until(() => dialog() !== null);
        expect(dialog()!.textContent).toContain("ready to receive books via USB cable");
        expect(importLostBooks).not.toHaveBeenCalled();
    });

    test("without a Bloom folder, asks for a book from Bloom Editor first", async () => {
        getOldBloomFolder.mockResolvedValue({ exists: false, hasAccess: false });
        await showBookList();
        await chooseInDrawer("Receive books via USB");

        expect(toasts()).toEqual([]);
        expect(showProblem.mock.calls).toEqual([
            ["Please send a book from Bloom Editor and then choose this command again"],
        ]);
        expect(dialog()).toBeNull();
    });

    test("without access, asks for the Bloom folder, adds its books, and then says that the app is ready", async () => {
        importLostBooks.mockResolvedValue({ outcome: "searched", failed: [] });
        await showBookList();
        await chooseInDrawer("Receive books via USB");

        await until(() => dialog() !== null);
        expect(dialog()!.textContent).toContain("To receive books via USB");
        expect(dialog()!.querySelector("[data-testid=use-this-folder]")).not.toBeNull();
        await click("OK");

        expect(importLostBooks.mock.calls).toEqual([[{ pickFolder: true }]]);
        await until(() => dialog()?.textContent?.includes("ready to receive books via USB cable") === true);
        // Unlike Find lost books, it does not say when it found nothing.
        expect(toasts()).toEqual([]);
    });

    test("a picker closed without a folder does not say that the app is ready", async () => {
        await showBookList();
        await chooseInDrawer("Receive books via USB");
        await until(() => dialog() !== null);
        await click("OK");
        await until(() => dialog() === null);
    });
});

describe("the request for the Bloom folder, for the analytics' deviceId.json", () => {
    test("asks with the existing Bloom Reader's alert, then adds the picked folder's books, and the backend reads the Stats ID", async () => {
        takeStatsFolderRequest.mockResolvedValue({ ask: true });
        importLostBooks.mockResolvedValue({ outcome: "searched", newest: moon, failed: [] });
        await showBookList();

        expect(dialog()?.textContent).toContain("Select Bloom directory");
        expect(dialog()?.textContent).toContain("To finish setting up stats reporting");
        expect(dialog()?.querySelector("[data-testid=use-this-folder]")).not.toBeNull();
        await click("OK");

        expect(importLostBooks.mock.calls).toEqual([[{ pickFolder: true }]]);
        expect(toasts()).toEqual(["The Moon and the Cap added or updated"]);
        expect(getStatsId).toHaveBeenCalledOnce();
        await until(() => dialog() === null);
    });

    test("Android's Back opens the folder picker too, as the existing Bloom Reader's alert does however it closes", async () => {
        takeStatsFolderRequest.mockResolvedValue({ ask: true });
        await showBookList();
        await act(async () => listeners.get("backPressed")?.forEach((listener) => listener(undefined)));
        await until(() => dialog() === null);
        expect(importLostBooks.mock.calls).toEqual([[{ pickFolder: true }]]);
        // No folder was picked, so there is nothing to read.
        expect(getStatsId).not.toHaveBeenCalled();
    });

    test("nothing shows when the backend does not ask", async () => {
        await showBookList();
        expect(dialog()).toBeNull();
    });

    test("on a first run, it waits for the first-run offer, and asks only if the app still may not read the folder", async () => {
        takeFirstRunOffer.mockResolvedValue({ offer: true });
        // The backend asks while the app may not read the folder, which the first-run offer's folder picker grants.
        let granted = false;
        takeStatsFolderRequest.mockImplementation(async () => ({ ask: !granted }));
        importLostBooks.mockImplementation(async () => {
            granted = true;
            return { outcome: "searched", failed: [] };
        });
        await showBookList();

        expect(dialog()?.textContent).toContain("Check for Lost Books");
        expect(takeStatsFolderRequest).not.toHaveBeenCalled();
        await click("OK");
        await until(() => takeStatsFolderRequest.mock.calls.length === 1);

        expect(dialog()).toBeNull();
        expect(importLostBooks.mock.calls).toEqual([[{ pickFolder: true }]]);
        // The backend reads the Stats ID from the folder now that it may.
        expect(getStatsId).toHaveBeenCalledOnce();
    });

    test("on a first run, declining the first-run offer leaves the request to ask", async () => {
        takeFirstRunOffer.mockResolvedValue({ offer: true });
        takeStatsFolderRequest.mockResolvedValue({ ask: true });
        await showBookList();
        await click("Cancel");
        await until(() => dialog()?.textContent?.includes("Select Bloom directory") ?? false);
    });
});
