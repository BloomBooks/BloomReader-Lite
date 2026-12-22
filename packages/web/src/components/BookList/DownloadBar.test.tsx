import type { Downloads } from "bloom-reader-shared/dist/bridge/contract";
import type { Book } from "bloom-reader-shared/dist/models/BookOrShelf";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { SNACKBAR_MS } from "../../api/userMessages";
import { englishMessages } from "../../l10n/messages";
import { DownloadBar } from "./DownloadBar";
import { DOWNLOAD_FAILED_MS } from "./downloadStrip";

const { listeners, cancelDownloads, takeDownloads, showBookList, setDownloadStripShown } = vi.hoisted(() => ({
    listeners: new Map<string, (params: unknown) => void>(),
    cancelDownloads: vi.fn(async () => {}),
    takeDownloads: vi.fn(async (): Promise<object[]> => []),
    showBookList: vi.fn(async () => {}),
    setDownloadStripShown: vi.fn(async (_params: { shown: boolean }) => {}),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: { cancelDownloads, takeDownloads, showBookList, setDownloadStripShown },
        on: (event: string, listener: (params: unknown) => void) => {
            listeners.set(event, listener);
            return () => listeners.delete(event);
        },
    }),
}));

// Tells React that act() wraps each update here, as in a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;

let container: HTMLDivElement;
let root: Root;
const onReadNow = vi.fn();
const onAdded = vi.fn();

function book(id: string, title: string): Book {
    return { id, title, allTitles: {}, features: [], hasThumbnail: false, modifiedAt: 1, tags: [] };
}
const spider = book("book-1", "Spider");
const moon = book("book-2", "Moon");
const none: Downloads = { titles: [], progress: 0 };

beforeEach(() => {
    vi.useFakeTimers();
    listeners.clear();
    [cancelDownloads, takeDownloads, showBookList, setDownloadStripShown, onReadNow, onAdded].forEach((fn) =>
        fn.mockClear()
    );
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
});

async function showBar() {
    await act(async () =>
        root.render(
            <IntlProvider locale="en" messages={englishMessages}>
                <DownloadBar onReadNow={onReadNow} onAdded={onAdded} reading={false} />
            </IntlProvider>
        )
    );
}

function send(downloads: Downloads) {
    act(() => listeners.get("downloadsChanged")!({ downloads }));
}

/** A download ends: the backend says so, and the strip takes it, with the downloads as they were then. */
async function ended(downloads: Downloads, end: object) {
    takeDownloads.mockResolvedValueOnce([{ downloads, ...end }]);
    await act(async () => listeners.get("downloadsEnded")!({}));
}

const progressBar = () => container.querySelector('[role="progressbar"]');
const text = () => container.querySelector('[role="status"] > div')?.textContent;
const button = (label: string) =>
    [...container.querySelectorAll("button")].find((b) => b.textContent === label);
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

test("with no download running, there is no strip, and the host leaves no room for it", async () => {
    await showBar();
    expect(container.innerHTML).toBe("");
    expect(setDownloadStripShown.mock.calls).toEqual([[{ shown: false }]]);
});

test("one download shows its title and its progress in whole percents, and the host leaves room for the strip", async () => {
    await showBar();
    send({ titles: ["Spider Book"], progress: 0.426 });
    expect(text()).toBe("Downloading Spider Book");
    expect(progressBar()?.getAttribute("aria-valuenow")).toBe("42");
    expect(setDownloadStripShown).toHaveBeenLastCalledWith({ shown: true });
});

test("several downloads show one bar for them all", async () => {
    await showBar();
    send({ titles: ["Spider", "Moon"], progress: 0.5 });
    expect(text()).toBe("Downloading books");
    expect(progressBar()?.getAttribute("aria-valuenow")).toBe("50");
});

test("a download that adds its book says so for as long as a short toast, then says that it is complete, with READ NOW", async () => {
    await showBar();
    send({ titles: ["Spider"], progress: 0.3 });
    await ended(none, { added: spider });
    expect(text()).toBe("Spider added or updated");
    expect(progressBar()).toBeNull();
    expect(button("Read Now")).toBeDefined();
    pass(SNACKBAR_MS);
    expect(text()).toBe("Book download is complete");
    // It has no timeout, as in the existing Bloom Reader.
    pass(60_000);
    expect(text()).toBe("Book download is complete");
});

test("READ NOW leaves Bloom Library, opens the book and takes the strip away at once, with its message", async () => {
    await showBar();
    send({ titles: ["Spider"], progress: 0.3 });
    await ended(none, { added: spider });
    act(() => button("Read Now")!.click());
    expect(showBookList).toHaveBeenCalledOnce();
    expect(onReadNow).toHaveBeenCalledWith(spider);
    expect(container.innerHTML).toBe("");
    expect(setDownloadStripShown).toHaveBeenLastCalledWith({ shown: false });
});

test("several downloads at once end with Book downloads are complete and VIEW BOOKS, which leaves Bloom Library", async () => {
    await showBar();
    send({ titles: ["Spider", "Moon"], progress: 0.3 });
    await ended({ titles: ["Moon"], progress: 0.6 }, { added: spider });
    // The bar stays while a download runs, with the message of the one that ended in place of its text.
    expect(text()).toBe("Spider added or updated");
    expect(progressBar()).not.toBeNull();
    pass(SNACKBAR_MS);
    expect(text()).toBe("Downloading Moon");

    await ended(none, { added: moon });
    pass(SNACKBAR_MS);
    expect(text()).toBe("Book downloads are complete");
    act(() => button("View books")!.click());
    expect(showBookList).toHaveBeenCalledOnce();
    expect(onReadNow).not.toHaveBeenCalled();
    expect(container.innerHTML).toBe("");
});

test("after several downloads, a later single one is reported as a single one", async () => {
    await showBar();
    send({ titles: ["Spider", "Moon"], progress: 0.3 });
    await ended({ titles: ["Moon"], progress: 0.6 }, { added: spider });
    await ended(none, { added: moon });
    send({ titles: ["Spider"], progress: 0.1 });
    await ended(none, { added: spider });
    pass(SNACKBAR_MS);
    expect(text()).toBe("Book download is complete");
});

test("a download that starts takes the place of the complete bar", async () => {
    await showBar();
    send({ titles: ["Spider"], progress: 0.3 });
    await ended(none, { added: spider });
    send({ titles: ["Moon"], progress: 0.1 });
    pass(SNACKBAR_MS);
    expect(text()).toBe("Downloading Moon");
    expect(button("Read Now")).toBeUndefined();
});

test("a download that fails says so for as long as a long toast, and the strip then goes", async () => {
    await showBar();
    send({ titles: ["Spider"], progress: 0.3 });
    await ended(none, { failed: true });
    expect(text()).toBe("A problem occurred while downloading that book.");
    expect(button("Read Now")).toBeUndefined();
    pass(DOWNLOAD_FAILED_MS - 100);
    expect(text()).toBe("A problem occurred while downloading that book.");
    pass(200);
    expect(container.innerHTML).toBe("");
    expect(setDownloadStripShown).toHaveBeenLastCalledWith({ shown: false });
});

test("a download that is cancelled takes the strip away, with no complete bar, even after another download added its book", async () => {
    await showBar();
    send({ titles: ["Spider", "Moon"], progress: 0.3 });
    await ended({ titles: ["Moon"], progress: 0.6 }, { added: spider });
    pass(SNACKBAR_MS);
    act(() => button("Cancel")!.click());
    expect(cancelDownloads).toHaveBeenCalledOnce();
    send(none);
    expect(container.innerHTML).toBe("");
});

test("the strip takes, as it starts, what ended before it could hear of it, and passes on each item added", async () => {
    // A book that the system downloaded while the app was not running, which waits in the backend.
    takeDownloads.mockResolvedValueOnce([{ downloads: none, added: spider }]);
    await showBar();
    expect(takeDownloads).toHaveBeenCalledOnce();
    expect(text()).toBe("Spider added or updated");
    expect(onAdded).toHaveBeenCalledWith(spider);
});
