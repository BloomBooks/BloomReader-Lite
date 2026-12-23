import type { BackendEventName, LostBooks } from "bloom-reader-shared/bridge/contract";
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
    setHandlesBack,
    getOldBloomFolder,
    importLostBooks,
    takeArrivals,
} = vi.hoisted(() => ({
    listeners: new Map<string, Set<(params: unknown) => void>>(),
    setHandlesBack: vi.fn(async (_params: { handles: boolean }) => {}),
    showMessage: vi.fn((_text: string) => {}),
    showProblem: vi.fn((_text: string, _title?: string) => {}),
    getOldBloomFolder: vi.fn(),
    importLostBooks: vi.fn(async (_params: { pickFolder: boolean }): Promise<LostBooks> => ({ outcome: "cancelled" })),
    takeArrivals: vi.fn(),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            getBookCollection: async () => ({ books: [], shelves: [] }),
            setHandlesBack,
            setDownloadStripShown: async () => {},
            takeDownloads: async () => [],
            getAppVersion: async () => androidAppVersion("1.0.0"),
            sendReadingStats: async () => ({ allSent: true }),
            getOldBloomFolder,
            takeBookToReopen: async () => ({ bookId: null, shelfIds: [] }),
            getSdCardOffer: async () => ({ offer: false }),
            getStatsId: async () => ({ statsId: null }),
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
    getOldBloomFolder.mockReset().mockResolvedValue({ exists: true, hasAccess: false, chosenInPicker: false, neededForStatsId: false });
    importLostBooks.mockReset();
    searchGives({ outcome: "cancelled" });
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
/** How many searches showed the folder picker. */
const pickerOpened = () => importLostBooks.mock.calls.filter(([{ pickFolder }]) => pickFolder).length;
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

/**
 * What a search gives. As on Android 11 and later, the app may read the Bloom folder only once the user picks it, unless
 * `getOldBloomFolder` says that it has access.
 */
function searchGives(result: LostBooks) {
    importLostBooks.mockImplementation(async ({ pickFolder }) =>
        pickFolder || (await getOldBloomFolder()).hasAccess ? result : { outcome: "needsFolder" }
    );
}

const lostBooksRow = () =>
    [...document.querySelectorAll<HTMLElement>('[role="button"]')].find((row) => row.textContent === "Check for Lost Books");

describe("the Check for Lost Books row", () => {
    test("shows while the Bloom folder exists and the app may not read it, and a tap asks for the folder in the folder picker, adds its books and ends the row", async () => {
        importLostBooks.mockImplementation(async ({ pickFolder }) => {
            if (!pickFolder) return { outcome: "needsFolder" };
            getOldBloomFolder.mockResolvedValue({ exists: true, hasAccess: true, chosenInPicker: true, neededForStatsId: false });
            return { outcome: "searched", newest: moon, failed: [] };
        });
        await showBookList();
        expect(lostBooksRow()).toBeDefined();

        await act(async () => lostBooksRow()!.click());
        await until(() => dialog() !== null);
        expect(dialog()!.textContent).toContain("Select Bloom directory");
        expect(dialog()!.textContent).toContain("To find lost books");
        expect(dialog()!.querySelector("[data-testid=use-this-folder]")).not.toBeNull();
        await click("OK");

        expect(pickerOpened()).toBe(1);
        expect(toasts()).toEqual(["The Moon and the Cap added or updated"]);
        await until(() => lostBooksRow() === undefined);
    });

    test("a tap whose search may read the Bloom folder, as with the storage permission of Android 10 and earlier, needs no folder picker", async () => {
        importLostBooks.mockImplementation(async () => {
            getOldBloomFolder.mockResolvedValue({ exists: true, hasAccess: true, chosenInPicker: true, neededForStatsId: false });
            return { outcome: "searched", newest: moon, failed: [] };
        });
        await showBookList();
        await act(async () => lostBooksRow()!.click());

        expect(importLostBooks.mock.calls).toEqual([[{ pickFolder: false }]]);
        expect(dialog()).toBeNull();
        await until(() => lostBooksRow() === undefined);
    });

    test("a search that may not read the Bloom folder explains why it asks before the folder picker opens, as in the existing Bloom Reader", async () => {
        await showBookList();
        await act(async () => lostBooksRow()!.click());
        await until(() => dialog()?.textContent?.includes("To find lost books") === true);
        expect(pickerOpened()).toBe(0);
    });

    test.each([
        ["there is no Bloom folder", { exists: false, hasAccess: false, chosenInPicker: false, neededForStatsId: false }],
        ["the app may read the Bloom folder", { exists: true, hasAccess: true, chosenInPicker: true, neededForStatsId: false }],
    ])("does not show when %s", async (_, folder) => {
        getOldBloomFolder.mockResolvedValue(folder);
        await showBookList();
        expect(lostBooksRow()).toBeUndefined();
    });

    test("looks again when the app comes back to the front, where the user may have changed its permissions", async () => {
        getOldBloomFolder.mockResolvedValue({ exists: true, hasAccess: true, chosenInPicker: true, neededForStatsId: false });
        await showBookList();
        expect(lostBooksRow()).toBeUndefined();
        getOldBloomFolder.mockResolvedValue({ exists: true, hasAccess: false, chosenInPicker: false, neededForStatsId: false });
        await act(async () => listeners.get("appActive")?.forEach((listener) => listener({ active: true })));
        expect(lostBooksRow()).toBeDefined();
    });

    test("goes once another search grants the folder, such as Find lost books in the drawer", async () => {
        await showBookList();
        importLostBooks.mockImplementation(async () => {
            getOldBloomFolder.mockResolvedValue({ exists: true, hasAccess: true, chosenInPicker: true, neededForStatsId: false });
            return { outcome: "searched", failed: [] };
        });
        await chooseInDrawer("Find lost books");
        await until(() => dialog() !== null);
        await click("OK");
        await until(() => lostBooksRow() === undefined);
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

    expect(pickerOpened()).toBe(1);
});

describe("Find lost books", () => {
    test("with the Bloom folder chosen in the folder picker, searches it at once and says when it found nothing", async () => {
        getOldBloomFolder.mockResolvedValue({ exists: true, hasAccess: true, chosenInPicker: true, neededForStatsId: false });
        searchGives({ outcome: "searched", failed: [] });
        await showBookList();
        await chooseInDrawer("Find lost books");

        expect(importLostBooks.mock.calls).toEqual([[{ pickFolder: false }]]);
        expect(toasts()).toEqual(["No lost books found."]);
        expect(dialog()).toBeNull();
    });

    test("with the storage permission alone, asks for the Bloom folder in the folder picker, as the existing Bloom Reader does", async () => {
        getOldBloomFolder.mockResolvedValue({ exists: true, hasAccess: true, chosenInPicker: false, neededForStatsId: false });
        searchGives({ outcome: "searched", failed: [] });
        await showBookList();
        await chooseInDrawer("Find lost books");

        await until(() => dialog() !== null);
        expect(dialog()!.textContent).toContain("To find lost books");
        await click("OK");
        expect(importLostBooks.mock.calls).toEqual([[{ pickFolder: true }]]);
    });

    test("without access, asks for the Bloom folder, then shows the folder picker and highlights the newest book", async () => {
        searchGives({ outcome: "searched", newest: moon, failed: [] });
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
        getOldBloomFolder.mockResolvedValue({ exists: true, hasAccess: true, chosenInPicker: true, neededForStatsId: false });
        searchGives({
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
        getOldBloomFolder.mockResolvedValue({ exists: true, hasAccess: true, chosenInPicker: true, neededForStatsId: false });
        await showBookList();
        await chooseInDrawer("Receive books via USB");

        await until(() => dialog() !== null);
        expect(dialog()!.textContent).toContain("ready to receive books via USB cable");
        expect(importLostBooks).not.toHaveBeenCalled();
    });

    test("without a Bloom folder, asks for a book from Bloom Editor first", async () => {
        getOldBloomFolder.mockResolvedValue({ exists: false, hasAccess: false, chosenInPicker: false, neededForStatsId: false });
        await showBookList();
        await chooseInDrawer("Receive books via USB");

        expect(toasts()).toEqual([]);
        expect(showProblem.mock.calls).toEqual([
            ["Please send a book from Bloom Editor and then choose this command again"],
        ]);
        expect(dialog()).toBeNull();
    });

    test("without access, asks for the Bloom folder, adds its books, and then says that the app is ready", async () => {
        searchGives({ outcome: "searched", failed: [] });
        await showBookList();
        await chooseInDrawer("Receive books via USB");

        await until(() => dialog() !== null);
        expect(dialog()!.textContent).toContain("To receive books via USB");
        expect(dialog()!.querySelector("[data-testid=use-this-folder]")).not.toBeNull();
        await click("OK");

        expect(pickerOpened()).toBe(1);
        await until(() => dialog()?.textContent?.includes("ready to receive books via USB cable") === true);
        // Unlike Find lost books, it does not say when it found nothing.
        expect(toasts()).toEqual([]);
    });

    test("on Android 10 and earlier, asks for the storage permission, and once it is granted adds the folder's books and says that the app is ready", async () => {
        // The backend asked, and the user granted it.
        importLostBooks.mockResolvedValue({ outcome: "searched", failed: [] });
        await showBookList();
        await chooseInDrawer("Receive books via USB");

        await until(() => dialog()?.textContent?.includes("ready to receive books via USB cable") === true);
        expect(importLostBooks.mock.calls).toEqual([[{ pickFolder: false }]]);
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
    test("asks with the existing Bloom Reader's alert, then adds the picked folder's books", async () => {
        getOldBloomFolder.mockResolvedValue({
            exists: true,
            hasAccess: false,
            chosenInPicker: false,
            neededForStatsId: true,
        });
        searchGives({ outcome: "searched", newest: moon, failed: [] });
        await showBookList();

        expect(dialog()?.textContent).toContain("Select Bloom directory");
        expect(dialog()?.textContent).toContain("To finish setting up stats reporting");
        expect(dialog()?.querySelector("[data-testid=use-this-folder]")).not.toBeNull();
        await click("OK");

        expect(pickerOpened()).toBe(1);
        expect(toasts()).toEqual(["The Moon and the Cap added or updated"]);
        await until(() => dialog() === null);
    });

    test("Android's Back opens the folder picker too, as the existing Bloom Reader's alert does however it closes", async () => {
        getOldBloomFolder.mockResolvedValue({
            exists: true,
            hasAccess: false,
            chosenInPicker: false,
            neededForStatsId: true,
        });
        await showBookList();
        await act(async () => listeners.get("backPressed")?.forEach((listener) => listener(undefined)));
        await until(() => dialog() === null);
        expect(pickerOpened()).toBe(1);
    });

    test("nothing shows when the backend does not ask", async () => {
        await showBookList();
        expect(dialog()).toBeNull();
    });

    test("on Android 10 and earlier, asks for the storage permission, and once it is granted adds the folder's books without the alert", async () => {
        getOldBloomFolder.mockResolvedValue({
            exists: true,
            hasAccess: false,
            chosenInPicker: false,
            neededForStatsId: true,
        });
        // The backend asked, and the user granted it.
        importLostBooks.mockResolvedValue({ outcome: "searched", newest: moon, failed: [] });
        await showBookList();

        expect(dialog()).toBeNull();
        expect(importLostBooks.mock.calls).toEqual([[{ pickFolder: false }]]);
        expect(toasts()).toEqual(["The Moon and the Cap added or updated"]);
    });
});
