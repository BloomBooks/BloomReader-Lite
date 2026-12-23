import type { BookTransfer, DownloadCallbacks } from "bloom-reader-shared/backend/downloads";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { createDownloader, type OfferedDownload } from "./downloader";

let item: OfferedDownload & { received: number };
let handlers: { updated: (state: "progressing" | "interrupted") => void; done: (state: "completed" | "cancelled" | "interrupted") => void };
// Electron destroys an item once it is done.
let destroyed: boolean;
let moved: string[][];
let removed: string[];
let callbacks: DownloadCallbacks;
let downloader: ReturnType<typeof createDownloader>;

beforeEach(() => {
    destroyed = false;
    moved = [];
    removed = [];
    handlers = { updated: () => {}, done: () => {} };
    callbacks = { onProgress: vi.fn(), check: vi.fn(async () => {}) };
    item = {
        received: 0,
        setSavePath: vi.fn(),
        getReceivedBytes: () => item.received,
        getTotalBytes: () => 100,
        canResume: () => true,
        resume: vi.fn(),
        cancel: vi.fn(() => {
            if (destroyed) throw new TypeError("Object has been destroyed");
            handlers.done("cancelled");
        }),
        on: (_event, listener) => (handlers.updated = (state) => listener({}, state)),
        once: (_event, listener) => 
            (handlers.done = (state) => {
                destroyed = true;
                listener({}, state);
            }),
    };
    downloader = createDownloader({
        newFilePath: () => "temp/1",
        urlOf: (path) => `file:///${path}`,
        move: async (from, to) => void moved.push([from, to]),
        removeFile: (path) => void removed.push(path),
    });
});

function start(): BookTransfer {
    let transfer!: BookTransfer;
    downloader.offer(item, () => {
        transfer = downloader.download({ url: "https://example.org/Moon.bloompub", bookPath: "file:///Books/Moon.bloompub" }, callbacks);
    });
    return transfer;
}

test("the book arrives outside the books folder, and moves there once it has passed its check", async () => {
    const { done } = start();
    expect(item.setSavePath).toHaveBeenCalledWith("temp/1");
    item.received = 40;
    handlers.updated("progressing");
    expect(callbacks.onProgress).toHaveBeenCalledWith(40, 100);
    expect(moved).toEqual([]);
    handlers.done("completed");
    await done;
    expect(callbacks.check).toHaveBeenCalledWith("file:///temp/1");
    expect(moved).toEqual([["temp/1", "file:///Books/Moon.bloompub"]]);
});

test("a book that does not pass its check leaves nothing behind", async () => {
    callbacks.check = async () => {
        throw new Error("not a book");
    };
    const { done } = start();
    handlers.done("completed");
    await expect(done).rejects.toThrow("not a book");
    expect([moved, removed]).toEqual([[], ["temp/1"]]);
});

test("cancelling stops the download, also while the book is checked", async () => {
    const first = start();
    first.cancel();
    await expect(first.done).rejects.toThrow("cancelled");

    let checked!: () => void;
    callbacks.check = () => new Promise((resolve) => (checked = resolve));
    destroyed = false;
    const second = start();
    handlers.done("completed");
    await vi.waitFor(() => expect(checked).toBeDefined());
    second.cancel();
    checked();
    await expect(second.done).rejects.toThrow("cancelled");
    expect(moved).toEqual([]);
});

test("a download whose connection breaks goes on, and fails when it keeps breaking", async () => {
    const { done } = start();
    for (let i = 0; i < 3; i++) handlers.updated("interrupted");
    expect(item.resume).toHaveBeenCalledTimes(3);
    expect(item.cancel).not.toHaveBeenCalled();
    handlers.updated("interrupted");
    await expect(done).rejects.toThrow();
});

test("an item that nothing takes, such as one whose URL names no file, is cancelled", () => {
    downloader.offer(item, () => {});
    expect(item.cancel).toHaveBeenCalledOnce();
});
