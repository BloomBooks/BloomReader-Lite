import type { Book, Shelf } from "@shared/models/BookOrShelf";
import type { DownloadProgress, DownloadTask } from "expo-file-system";
import { beforeEach, expect, test, vi } from "vite-plus/test";

// The service's own device uses these. The tests give it a fake device instead.
vi.mock("../constants/Locations", () => ({ Locations: {} }));
vi.mock("../models/BookCollection", () => ({
    importBookToCollection: () => {},
    importShelfToCollection: () => {},
}));
vi.mock("../util/FileUtil", () => ({}));
vi.mock("./downloadBook", () => ({ downloadBookFile: () => {} }));
const { track } = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock("../analytics/analytics", () => ({ track }));

import { downloadBook } from "../analytics/events";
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
let addBook: ReturnType<typeof vi.fn<DownloadDevice["addBook"]>>;
let addShelf: ReturnType<typeof vi.fn<DownloadDevice["addShelf"]>>;
let service: ReturnType<typeof createDownloadService>;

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

beforeEach(() => {
    running = [];
    events = [];
    track.mockClear();
    addBook = vi.fn(async (bookPath: string) => ({ book: book(bookPath), meta }));
    addShelf = vi.fn(async (shelfPath: string) => shelf(shelfPath));
    const emit: EmitDownloadsChanged = (params) => {
        events.push(params);
    };
    service = createDownloadService(emit, {
        bookPathFor: (fileName) => `file:///books/${fileName}.bloompub`,
        download: (_url, bookPath, onProgress, onTaskCreated) =>
            new Promise<boolean>((resolve, reject) => {
                const download: FakeDownload = {
                    bookPath,
                    progress: (bytesWritten, totalBytes) =>
                        onProgress({ bytesWritten, totalBytes } as DownloadProgress),
                    finish: () => resolve(true),
                    fail: () => reject(new Error("The connection was lost")),
                    cancelled: false,
                };
                // Like Expo's, a cancelled task rejects its downloadAsync.
                onTaskCreated({
                    cancel: () => {
                        download.cancelled = true;
                        reject(new Error("Cancelled"));
                    },
                } as DownloadTask);
                running.push(download);
            }),
        addBook,
        shelfPathFor: (fileName) => `file:///books/${fileName}.bloomshelf`,
        addShelf,
    });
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
    expect(running[0].bookPath).toBe("file:///books/Spider+Book.bloompub");
    expect(addBook).toHaveBeenCalledWith("file:///books/Spider+Book.bloompub");
    expect(events.at(-1)).toEqual({
            added: book("file:///books/Spider+Book.bloompub"),
            downloads: { titles: [], progress: 0 },
        });
});

test("a download that fails sends that it failed and adds no book", async () => {
    const done = service.start("https://example.org/b/Spider.bloompub");
    running[0].fail();
    await done;
    expect(addBook).not.toHaveBeenCalled();
    expect(events.at(-1)).toEqual({ downloads: { titles: [], progress: 0 }, failed: true });
});

test("a book that downloads but cannot be added sends that it failed", async () => {
    addBook.mockRejectedValueOnce(new Error("Not a book"));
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
    // What a book list that loads now is told.
    expect(service.getDownloads()).toEqual({
        titles: ["Spider", "Moon"],
        progress: 0.25,
    });

    service.cancelAll();
    await Promise.all([first, second]);
    expect(service.getDownloads()).toEqual({ titles: [], progress: 0 });
    expect(running.map((d) => d.cancelled)).toEqual([true, true]);
    expect(addBook).not.toHaveBeenCalled();
    expect(events.slice(-2)).toEqual([
        { downloads: { titles: [], progress: 0 } },
        { downloads: { titles: [], progress: 0 } },
    ]);
});

test("Cancel leaves alone a book whose file has already arrived", async () => {
    let addedBook: (book: Book) => void = () => {};
    addBook.mockReturnValueOnce(new Promise((resolve) => (addedBook = (b) => resolve({ book: b, meta }))));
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
    expect(addShelf).toHaveBeenCalledWith("file:///books/Animals.bloomshelf");
    expect(addBook).not.toHaveBeenCalled();
    expect(events.at(-1)).toEqual({
            added: shelf("file:///books/Animals.bloomshelf"),
            downloads: { titles: [], progress: 0 },
        });
});

test("a downloaded book sends Download Book, naming the Bloom Library page that asked for it, once it is in the collection", async () => {
    const page = "https://alpha.bloomlibrary.org/app-hosted-v1/language:af/book/FONq0aa85h?lang=af";
    let addedBook: (b: Book) => void = () => {};
    addBook.mockReturnValueOnce(new Promise((resolve) => (addedBook = (b) => resolve({ book: b, meta }))));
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
