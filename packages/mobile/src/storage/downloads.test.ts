import type { DownloadChange } from "bloom-reader-shared/bridge/contract";
import type { Book, Shelf } from "bloom-reader-shared/models/BookOrShelf";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

// The service's own device uses these. The tests give it a fake device instead.
vi.mock("./sdCard", () => ({ sdCardBooks: {}, isReadInPlace: () => false }));
vi.mock("../constants/Locations", () => ({ Locations: {} }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));
vi.mock("../models/BookCollection", () => ({
    importBookToCollection: () => {},
    importShelfToCollection: () => {},
}));
vi.mock("../util/FileUtil", () => ({}));
vi.mock("./downloadBook", () => ({ createBookDownloader: () => ({}) }));
vi.mock("./BookStorage", () => ({}));
vi.mock("./openFiles", () => ({}));
const { trackWithLocation: track } = vi.hoisted(() => ({ trackWithLocation: vi.fn() }));
vi.mock("../analytics/analytics", () => ({ trackWithLocation: track }));

import { downloadBook } from "../analytics/events";
import type { BookTransfer, DownloadCallbacks, FoundDownload } from "./downloadBook";
import { createDownloadService, DownloadDevice, DownloadEvents, ENDED_DOWNLOADS_KEY } from "./downloads";

/** A download that the test finishes, fails or reports progress for. */
type FakeDownload = {
    bookPath: string;
    progress: (bytesWritten: number, totalBytes: number) => void;
    finish: () => void;
    fail: () => void;
    cancelled: boolean;
};

let running: FakeDownload[];
/** What the page has heard: each change of the running downloads, and each download that ended, as it took it. */
let events: DownloadChange[];
let add: ReturnType<typeof vi.fn<DownloadDevice["add"]>>;
let check: ReturnType<typeof vi.fn<DownloadDevice["check"]>>;
let service: ReturnType<typeof createDownloadService>;
/** The fake device that `service` uses. */
let device: DownloadDevice;
/** What the device's storage holds, which outlives a run of the app. */
let stored: Map<string, string>;

function book(bookPath: string): Book {
    return {
        id: `id of ${bookPath}`,
        title: "Spider",
        allTitles: {},
        features: [],
        hasThumbnail: false,
        modifiedAt: 1,
        tags: [],
    };
}

const meta = { title: "Spider", allTitles: {}, bloomdVersion: 1, bookInstanceId: "spider-1" };

/** Runs a download that the test finishes, fails or reports progress for, as createBookDownloader's would. */
function fakeDownload(bookPath: string, { onProgress, check: checkDownload }: DownloadCallbacks): BookTransfer {
    let cancel = () => {};
    const done = new Promise<void>((resolve, reject) => {
        const download: FakeDownload = {
            bookPath,
            progress: onProgress,
            // Like createBookDownloader's, the downloaded file is checked before it takes the book's place.
            finish: () => checkDownload("file:///downloads/1.bloompub").then(resolve, reject),
            fail: () => reject(new Error("The connection was lost")),
            cancelled: false,
        };
        // Like the system's, a cancelled task rejects.
        cancel = () => {
            download.cancelled = true;
            reject(new Error("Cancelled"));
        };
        running.push(download);
    });
    return { done, cancel };
}

/** A page that hears each change, and takes the downloads that ended as soon as it hears that one did. */
const pageThatTakes = (service: () => ReturnType<typeof createDownloadService>): DownloadEvents => ({
    changed: (params) => void events.push(params),
    ended: () => void events.push(...service().take().slice(0, -1)),
});

/** The downloads that the device's resume finds, which ran on while the app was not following them. */
let found: FoundDownload[];

beforeEach(() => {
    running = [];
    found = [];
    events = [];
    track.mockClear();
    check = vi.fn(async () => {});
    add = vi.fn(async (path: string) =>
        path.endsWith(".bloomshelf") ? { item: shelf(path) } : { item: book(path), meta }
    );
    stored = new Map();
    device = {
        storage: {
            getItem: async (key) => stored.get(key) ?? null,
            setItem: async (key, value) => void stored.set(key, value),
        },
        pathFor: (fileName, extension) => `file:///books/${encodeURIComponent(fileName)}${extension}`,
        download: ({ bookPath }, callbacks) => fakeDownload(bookPath, callbacks),
        findDownloads: async () => found,
        check,
        add,
    };
    service = createDownloadService(
        pageThatTakes(() => service),
        device
    );
});

function shelf(shelfPath: string): Shelf {
    return {
        id: `id in ${shelfPath}`,
        label: [{ en: "Animals" }],
        name: "Animals",
        color: "ffcc00",
        tags: [],
    };
}

/** Lets the service handle what a fake download did. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a download reports its progress in whole percents, then puts the book in the collection and sends it as added", async () => {
    const done = service.start("https://example.org/b/Spider+Book.bloompub");
    expect(events).toEqual([
        { downloads: { titles: ["Spider Book"], progress: 0 } },
    ]);

    // The server has not said how long the file is.
    running[0].progress(10, -1);
    running[0].progress(50, 200);
    // Still 25 percent.
    running[0].progress(51, 200);
    expect(events.slice(1)).toEqual([
        { downloads: { titles: ["Spider Book"], progress: 0.25 } },
    ]);

    running[0].finish();
    await done;
    expect(running[0].bookPath).toBe("file:///books/Spider%2BBook.bloompub");
    expect(add).toHaveBeenCalledWith("file:///books/Spider%2BBook.bloompub");
    expect(events.at(-1)).toEqual({
            added: book("file:///books/Spider%2BBook.bloompub"),
            downloads: { titles: [], progress: 0 },
        });
});

test("a book is saved under its decoded name, which may hold % and #", async () => {
    const done = service.start("https://s3.example.org/bloom/abc/100%25%20sure%23.bloompub");
    running[0].finish();
    await done;
    expect(running[0].bookPath).toBe("file:///books/100%25%20sure%23.bloompub");
});

test("a download that fails sends that it failed and adds no book", async () => {
    const done = service.start("https://example.org/b/Spider.bloompub");
    running[0].fail();
    await done;
    expect(add).not.toHaveBeenCalled();
    expect(events.at(-1)).toEqual({ downloads: { titles: [], progress: 0 }, failed: true });
});

test("a download is checked as a book, or as a shelf, as its URL says, before it takes the place of any copy", async () => {
    const bookDone = service.start("https://example.org/b/Spider.bloompub");
    running[0].finish();
    await bookDone;
    const shelfDone = service.start("https://example.org/b/Animals.bloomshelf");
    running[1].finish();
    await shelfDone;
    expect(check.mock.calls).toEqual([
        ["file:///downloads/1.bloompub", "book"],
        ["file:///downloads/1.bloompub", "shelf"],
    ]);
});

test("a download that is not a book that the app can read sends that it failed and adds nothing", async () => {
    check.mockRejectedValueOnce(new Error("The book has no HTML file."));
    const done = service.start("https://example.org/b/Spider.bloompub");
    running[0].finish();
    await done;
    expect(add).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
    expect(events.at(-1)).toEqual({ downloads: { titles: [], progress: 0 }, failed: true });
});

test("a book that downloads but cannot be added sends that it failed", async () => {
    add.mockRejectedValueOnce(new Error("Not a book"));
    const done = service.start("https://example.org/b/Spider.bloompub");
    running[0].finish();
    await done;
    expect(events.at(-1)?.failed).toBe(true);
});

test("a URL that names no file sends that it failed and downloads nothing", async () => {
    await service.start("https://example.org/b/");
    expect(running).toEqual([]);
    expect(events).toEqual([
        { downloads: { titles: [], progress: 0 }, failed: true },
    ]);
});

test("several downloads show the average of their progress, and Cancel stops them all", async () => {
    const first = service.start("https://example.org/b/Spider.bloompub");
    const second = service.start("https://example.org/b/Moon.bloompub");
    running[0].progress(50, 100);
    expect(events.at(-1)).toEqual({ downloads: { titles: ["Spider", "Moon"], progress: 0.25 } });

    service.cancelAll();
    await Promise.all([first, second]);
    expect(running.map((d) => d.cancelled)).toEqual([true, true]);
    expect(add).not.toHaveBeenCalled();
    expect(events.slice(-2)).toEqual([
        { downloads: { titles: [], progress: 0 } },
        { downloads: { titles: [], progress: 0 } },
    ]);
});

test("Cancel leaves alone a book whose file has already arrived", async () => {
    let addedBook: (book: Book) => void = () => {};
    add.mockReturnValueOnce(new Promise((resolve) => (addedBook = (b) => resolve({ item: b, meta }))));
    const done = service.start("https://example.org/b/Spider.bloompub");
    running[0].finish();
    await settle();

    service.cancelAll();
    addedBook(book("file:///books/Spider.bloompub"));
    await done;
    expect(running[0].cancelled).toBe(false);
    expect(events.at(-1)?.added).toBeDefined();
});

test("a .bloomshelf download is saved as a shelf, put in the collection as a shelf, and sent as added", async () => {
    const done = service.start("https://example.org/b/Animals.bloomshelf");
    running[0].finish();
    await done;
    expect(running[0].bookPath).toBe("file:///books/Animals.bloomshelf");
    expect(add.mock.calls).toEqual([["file:///books/Animals.bloomshelf"]]);
    expect(events.at(-1)).toEqual({
            added: shelf("file:///books/Animals.bloomshelf"),
            downloads: { titles: [], progress: 0 },
        });
});

test("a downloaded book sends Download Book, naming the Bloom Library page that asked for it, once it is in the collection", async () => {
    const page = "https://alpha.bloomlibrary.org/app-hosted-v1/language:af/book/FONq0aa85h?lang=af";
    let addedBook: (b: Book) => void = () => {};
    add.mockReturnValueOnce(new Promise((resolve) => (addedBook = (b) => resolve({ item: b, meta }))));
    const done = service.start("https://example.org/b/Spider.bloompub", page);
    running[0].finish();
    await settle();
    expect(track).not.toHaveBeenCalled();

    addedBook(book("file:///books/Spider.bloompub"));
    await done;
    expect(track.mock.calls).toEqual([downloadBook(meta, page)]);
});

test("a book whose download no page asked for sends Download Book without a page, and a shelf sends nothing", async () => {
    const bookDone = service.start("https://example.org/b/Spider.bloompub");
    running[0].finish();
    await bookDone;
    expect(track.mock.calls).toEqual([downloadBook(meta, "")]);

    const shelfDone = service.start("https://example.org/b/Animals.bloomshelf");
    running[1].finish();
    await shelfDone;
    expect(track).toHaveBeenCalledOnce();
});

/** A download that the device's resume finds, for the URL and the page that asked for it. */
/** The URLs of the found downloads that the service discarded. */
let discarded: string[] = [];

function foundDownload(url: string, sourcePage?: string): FoundDownload {
    return {
        url,
        sourcePage,
        follow: (bookPath, callbacks) => fakeDownload(bookPath, callbacks),
        discard: () => void discarded.push(url),
    };
}

test("a download that ran on while the app was not following it shows in the progress bar, and once it ends its book is added and sends Download Book with its page", async () => {
    const page = "https://alpha.bloomlibrary.org/app-hosted-v1/language:af/book/FONq0aa85h?lang=af";
    found = [foundDownload("https://example.org/b/Spider+Book.bloompub", page)];
    await service.resume();
    expect(events).toEqual([{ downloads: { titles: ["Spider Book"], progress: 0 } }]);

    running[0].progress(30, 100);
    expect(events.at(-1)).toEqual({ downloads: { titles: ["Spider Book"], progress: 0.3 } });
    running[0].finish();
    await settle();
    expect(running[0].bookPath).toBe("file:///books/Spider%2BBook.bloompub");
    expect(check).toHaveBeenCalledWith("file:///downloads/1.bloompub", "book");
    expect(track.mock.calls).toEqual([downloadBook(meta, page)]);
    expect(events.at(-1)).toEqual({
        added: book("file:///books/Spider%2BBook.bloompub"),
        downloads: { titles: [], progress: 0 },
    });
});

test("a download that ran on and fails as it is followed, as one whose check the app's stopping cut off twice, sends that it failed", async () => {
    const done = Promise.reject(new Error("The app stopped each time that it checked the book."));
    found = [{ ...foundDownload("https://example.org/b/Spider.bloompub"), follow: () => ({ done, cancel: () => {} }) }];
    await service.resume();
    await settle();
    expect(add).not.toHaveBeenCalled();
    expect(events.at(-1)).toEqual({ downloads: { titles: [], progress: 0 }, failed: true });
});

test("resume answers once it has found the downloads, without waiting for them to end", async () => {
    found = [foundDownload("https://example.org/b/Spider.bloompub"), foundDownload("https://example.org/b/Animals.bloomshelf")];
    await service.resume();
    expect(running.map((d) => d.bookPath)).toEqual([
        "file:///books/Spider.bloompub",
        "file:///books/Animals.bloomshelf",
    ]);
    expect(events.at(-1)).toEqual({ downloads: { titles: ["Spider", "Animals"], progress: 0 } });
});

test("Cancel stops a download that ran on while the app was not following it, together with one that the app started", async () => {
    found = [foundDownload("https://example.org/b/Spider.bloompub")];
    await service.resume();
    const started = service.start("https://example.org/b/Moon.bloompub");

    service.cancelAll();
    await started;
    await settle();
    expect(running.map((d) => d.cancelled)).toEqual([true, true]);
    expect(add).not.toHaveBeenCalled();
    expect(events.at(-1)).toEqual({ downloads: { titles: [], progress: 0 } });
});

test("a download that the device cannot even start sends that it failed and leaves the progress bar", async () => {
    const throwing: ReturnType<typeof createDownloadService> = createDownloadService(
        pageThatTakes(() => throwing),
        {
            ...device,
            download: () => {
                throw new Error("The disk is full");
            },
        }
    );
    await throwing.start("https://example.org/b/Spider.bloompub");
    expect(events.at(-1)).toEqual({ downloads: { titles: [], progress: 0 }, failed: true });
});

test("a download that ended waits until the page takes it, such as while no page hears that it ended; the page then gets each that ended and the downloads as they are, and each only once", async () => {
    const ended = vi.fn();
    const noPage = createDownloadService({ changed: () => {}, ended }, device);
    const spider = noPage.start("https://example.org/b/Spider.bloompub");
    running[0].progress(30, 100);
    running[0].finish();
    await spider;
    void noPage.start("https://example.org/b/Moon.bloompub");
    running[1].progress(40, 100);
    expect(ended).toHaveBeenCalledOnce();

    expect(noPage.take()).toEqual([
        { downloads: { titles: [], progress: 0 }, added: book("file:///books/Spider.bloompub") },
        { downloads: { titles: ["Moon"], progress: 0.4 } },
    ]);
    expect(noPage.take()).toEqual([{ downloads: { titles: ["Moon"], progress: 0.4 } }]);
});

test("a page that takes when nothing ended gets the downloads as they are", () => {
    expect(service.take()).toEqual([{ downloads: { titles: [], progress: 0 } }]);
});

test("a download that failed while the app was not running sends that it failed once it is followed", async () => {
    found = [foundDownload("https://example.org/b/Spider.bloompub")];
    await service.resume();
    running[0].fail();
    await settle();
    expect(events.at(-1)).toEqual({ downloads: { titles: [], progress: 0 }, failed: true });
    expect(add).not.toHaveBeenCalled();
});

test("a download found at the start whose URL names no file is discarded, not shown", async () => {
    discarded = [];
    found = [foundDownload("https://example.org/b/")];
    await service.resume();
    expect(discarded).toEqual(["https://example.org/b/"]);
    expect(running).toEqual([]);
    expect(events).toEqual([]);
});

describe("a download that ends while the app is in the background", () => {
    const noDownloads = { titles: [], progress: 0 };
    const spiderAdded = { added: book("file:///books/Spider.bloompub"), downloads: noDownloads };

    test("waits until the app comes back, and the page then gets it once", async () => {
        service.setInBackground(true);
        const done = service.start("https://example.org/b/Spider.bloompub");
        running[0].finish();
        await done;
        // Also when the page asks for another reason.
        expect(service.take()).toEqual([{ downloads: noDownloads }]);
        expect(events.at(-1)).toEqual({ downloads: { titles: ["Spider"], progress: 0 } });

        service.setInBackground(false);
        expect(events.at(-1)).toEqual(spiderAdded);
        expect(service.take()).toEqual([{ downloads: noDownloads }]);
    });

    /** Another run of the app, whose page takes the downloads that ended. */
    async function nextRun() {
        events = [];
        track.mockClear();
        service = createDownloadService(pageThatTakes(() => service), device);
        await service.resume();
        await settle();
    }

    test("reaches the page of the app's next run when the system ended the app there, without a second Download Book", async () => {
        service.setInBackground(true);
        const spider = service.start("https://example.org/b/Spider.bloompub");
        const moon = service.start("https://example.org/b/Moon.bloompub");
        running[0].finish();
        running[1].fail();
        await Promise.all([spider, moon]);
        await settle();

        await nextRun();
        // In the order in which they ended.
        expect(events).toEqual([{ failed: true, downloads: noDownloads }, spiderAdded]);
        expect(track).not.toHaveBeenCalled();
        // The page has taken them, so the run after has nothing to tell.
        await nextRun();
        expect(events).toEqual([]);
    });

    test("is added by the app's next run when the system ended the app while it added the book", async () => {
        add.mockReturnValueOnce(new Promise(() => {}));
        void service.start("https://example.org/b/Spider.bloompub");
        running[0].finish();
        await settle();
        expect(events.at(-1)?.added).toBeUndefined();

        await nextRun();
        expect(events).toEqual([spiderAdded]);
    });

    test("is still stored when another ends while the next run reads it, and when the system ends that run too", async () => {
        stored.set(ENDED_DOWNLOADS_KEY, JSON.stringify([{ url: "https://example.org/b/Spider.bloompub" }]));
        // That run never ends the adding of the book.
        add.mockReturnValueOnce(new Promise(() => {}));
        const second = createDownloadService({ changed: () => {}, ended: () => {} }, device);
        void second.resume();
        await second.start("https://example.org/b/");
        await settle();

        await nextRun();
        expect(events).toEqual([{ failed: true, downloads: noDownloads }, spiderAdded]);
    });

    test("does not keep the app from following the downloads that ran on when what it stored cannot be read", async () => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        stored.set(ENDED_DOWNLOADS_KEY, "not json");
        found = [foundDownload("https://example.org/b/Moon.bloompub")];
        await service.resume();
        expect(events).toEqual([{ downloads: { titles: ["Moon"], progress: 0 } }]);
    });
});
