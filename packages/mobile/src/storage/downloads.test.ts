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
vi.mock("./downloadBook", () => ({ downloadBookFile: () => {}, emptyDownloadsFolder: () => {} }));
vi.mock("./backgroundDownloader", () => ({ bgDownloaderDownloadFile: () => {}, resumeBgDownloaderDownloads: () => {} }));
vi.mock("./backgroundDownload", () => ({ backgroundDownloadFile: () => {}, resumeBackgroundDownloads: () => {} }));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
const { track } = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock("../analytics/analytics", () => ({ track }));

import { downloadBook } from "../analytics/events";
import type { ResumedDownload } from "./backgroundDownload";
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
/** The downloads that the fake device says a previous run of the app started. */
let resumable: ResumedDownload[];
let events: Parameters<EmitDownloadsChanged>[0][];
let add: ReturnType<typeof vi.fn<DownloadDevice["add"]>>;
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
    resumable = [];
    events = [];
    track.mockClear();
    add = vi.fn(async (path: string) =>
        path.endsWith(".bloomshelf") ? { item: shelf(path) } : { item: book(path), meta }
    );
    const emit: EmitDownloadsChanged = (params) => {
        events.push(params);
    };
    service = createDownloadService(emit, {
        pathFor: (fileName, extension) => `file:///books/${fileName}${extension}`,
        download: (_url, bookPath, onProgress, onTaskCreated) => fakeDownload(bookPath, onProgress, onTaskCreated),
        resumable: async () => resumable,
        add,
    });
});

function fakeDownload(
    bookPath: string,
    onProgress: (progress: DownloadProgress) => void,
    onTaskCreated: (task: Pick<DownloadTask, "cancel">) => void
): Promise<boolean> {
    return new Promise<boolean>((resolve, reject) => {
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
            });
}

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
    expect(add).toHaveBeenCalledWith("file:///books/Spider+Book.bloompub");
    expect(events.at(-1)).toEqual({
            added: book("file:///books/Spider+Book.bloompub"),
            downloads: { titles: [], progress: 0 },
        });
});

test("a download that fails sends that it failed and adds no book", async () => {
    const done = service.start("https://example.org/b/Spider.bloompub");
    running[0].fail();
    await done;
    expect(add).not.toHaveBeenCalled();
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

test("at start, a download that a previous run started shows in the bar, and is added and sends Download Book with its page when it ends", async () => {
    const page = "https://alpha.bloomlibrary.org/app-hosted-v1/language:af/book/FONq0aa85h?lang=af";
    resumable = [
        {
            url: "https://example.org/b/Spider+Book.bloompub",
            bookPath: "file:///books/Spider+Book.bloompub",
            sourcePage: page,
            follow: (onProgress, onTaskCreated) =>
                fakeDownload("file:///books/Spider+Book.bloompub", onProgress, onTaskCreated),
        },
    ];
    await service.resume();
    expect(events).toEqual([{ downloads: { titles: ["Spider Book"], progress: 0 } }]);

    running[0].finish();
    await settle();
    await settle();
    expect(add).toHaveBeenCalledWith("file:///books/Spider+Book.bloompub");
    expect(track.mock.calls).toEqual([downloadBook(meta, page)]);
    expect(events.at(-1)?.added).toBeDefined();
});

test("Cancel stops a download that a previous run started", async () => {
    resumable = [
        {
            url: "https://example.org/b/Spider.bloompub",
            bookPath: "file:///books/Spider.bloompub",
            follow: (onProgress, onTaskCreated) => fakeDownload("file:///books/Spider.bloompub", onProgress, onTaskCreated),
        },
    ];
    await service.resume();
    service.cancelAll();
    await settle();
    expect(running[0].cancelled).toBe(true);
    expect(add).not.toHaveBeenCalled();
    expect(events.at(-1)).toEqual({ downloads: { titles: [], progress: 0 } });
});
