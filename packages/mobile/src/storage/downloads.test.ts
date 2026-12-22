import type { Book, Shelf } from "@shared/models/BookOrShelf";
import { beforeEach, expect, test, vi } from "vite-plus/test";

// The service's own device uses these. The tests give it a fake device instead.
vi.mock("./sdCard", () => ({ sdCardBooks: {}, isReadInPlace: () => false }));
vi.mock("../constants/Locations", () => ({ Locations: {} }));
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
import type { DownloadCallbacks, FoundDownload } from "./downloadBook";
import {
    createDownloadService,
    DownloadDevice,
    EmitDownloadsChanged,
} from "./downloads";

/** A download that the test finishes, fails or reports progress for. */
type FakeDownload = {
    bookPath: string;
    progress: (bytesWritten: number, totalBytes: number) => void;
    finish: () => void;
    fail: () => void;
    cancelled: boolean;
};

let running: FakeDownload[];
let events: Parameters<EmitDownloadsChanged>[0][];
let add: ReturnType<typeof vi.fn<DownloadDevice["add"]>>;
let check: ReturnType<typeof vi.fn<DownloadDevice["check"]>>;
let service: ReturnType<typeof createDownloadService>;
/** The fake device that `service` uses. */
let device: DownloadDevice;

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
function fakeDownload(
    bookPath: string,
    { onProgress, onTaskCreated, check: checkDownload }: DownloadCallbacks
): Promise<void> {
    return new Promise<void>((resolve, reject) => {
        const download: FakeDownload = {
            bookPath,
            progress: onProgress,
            // Like createBookDownloader's, the downloaded file is checked before it takes the book's place.
            finish: () => checkDownload("file:///downloads/1.bloompub").then(resolve, reject),
            fail: () => reject(new Error("The connection was lost")),
            cancelled: false,
        };
        // Like the system's, a cancelled task rejects.
        onTaskCreated({
            cancel: () => {
                download.cancelled = true;
                reject(new Error("Cancelled"));
            },
        });
        running.push(download);
    });
}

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
    const emit: EmitDownloadsChanged = (params) => {
        events.push(params);
    };
    device = {
        pathFor: (fileName, extension) => `file:///books/${encodeURIComponent(fileName)}${extension}`,
        download: ({ bookPath }, callbacks) => fakeDownload(bookPath, callbacks),
        resume: async () => found,
        check,
        add,
    };
    service = createDownloadService(emit, device);
    // The page listens from the start, except in the tests of what waits for it.
    service.listen();
    events.length = 0;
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
    const throwing = createDownloadService((params) => void events.push(params), {
        ...device,
        download: () => {
            throw new Error("The disk is full");
        },
    });
    throwing.listen();
    await throwing.start("https://example.org/b/Spider.bloompub");
    expect(events.at(-1)).toEqual({ downloads: { titles: [], progress: 0 }, failed: true });
});

test("until the page listens, the events wait; then it hears each download that ended and the downloads as they are, not each step", async () => {
    const late = createDownloadService((params) => void events.push(params), device);
    const spider = late.start("https://example.org/b/Spider.bloompub");
    running[0].progress(30, 100);
    running[0].finish();
    await spider;
    void late.start("https://example.org/b/Moon.bloompub");
    running[1].progress(40, 100);
    expect(events).toEqual([]);

    late.listen();
    expect(events).toEqual([
        { downloads: { titles: [], progress: 0 }, added: book("file:///books/Spider.bloompub") },
        { downloads: { titles: ["Moon"], progress: 0.4 } },
    ]);
    running[1].progress(50, 100);
    expect(events.at(-1)).toEqual({ downloads: { titles: ["Moon"], progress: 0.5 } });
});

test("a page that listens when nothing waited hears the downloads as they are", () => {
    service.listen();
    expect(events).toEqual([{ downloads: { titles: [], progress: 0 } }]);
});

test("once the page is gone, the events wait for the next page to listen", async () => {
    const spider = service.start("https://example.org/b/Spider.bloompub");
    events.length = 0;
    service.pageGone();
    running[0].finish();
    await spider;
    expect(events).toEqual([]);
    service.listen();
    expect(events).toEqual([
        { downloads: { titles: [], progress: 0 }, added: book("file:///books/Spider.bloompub") },
        { downloads: { titles: [], progress: 0 } },
    ]);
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
