import { beforeEach, expect, test, vi } from "vite-plus/test";
import type { DownloadCallbacks } from "bloom-reader-shared/backend/downloads";

// The downloader's own device uses these. The tests give it a fake device instead.
vi.mock("expo-file-system", () => ({ File: class {} }));
vi.mock("react-native-blob-util", () => ({ background: {}, config: () => ({}) }));
vi.mock("../util/FileUtil", () => ({ ensureFolder: () => {}, listEntryNames: () => [], safeUnlink: () => {} }));
vi.mock("../constants/Locations", () => ({
    Locations: { DownloadsFolder: "file:///documents/bl-downloads" },
}));

import {
    BackgroundDownloadDevice,
    createBookDownloader,
    SystemDownload,
    Transfer,
} from "./downloadBook";

const downloadsFolder = "file:///documents/bl-downloads";
const bookPath = "file:///documents/Books/Spider%20Book.bloompub";
const url = "https://example.org/Spider+Book.bloompub";

/** A download that the fake system runs, which the test finishes or fails. */
type SystemRecord = SystemDownload & {
    path: string;
    settled: Promise<void>;
    finish: () => void;
    fail: () => void;
    progress: ((written: number, total: number) => void)[];
};

// A fake file system, in which each file holds a string, and a fake system that runs the downloads.
let files: Map<string, string>;
let folders: Set<string>;
let system: Map<string, SystemRecord>;
let downloader: ReturnType<typeof createBookDownloader>;

function systemDownload(id: string, url: string, path: string): SystemRecord {
    let finish = () => {};
    let fail = () => {};
    const settled = new Promise<void>((resolve, reject) => {
        finish = () => {
            // Like the DownloadManager, the system puts the whole file at the path only once it has it.
            files.set(path, "the new book");
            resolve();
        };
        fail = () => {
            reject(new Error("The connection was lost"));
        };
    });
    // A test that never follows a download does not wait for it.
    settled.catch(() => {});
    const record: SystemRecord = { id, url, path, settled, finish, fail, progress: [] };
    system.set(id, record);
    return record;
}

/** A task for the download, as react-native-blob-util's fetch and attach give one. */
function transferOf(record: SystemRecord): Transfer {
    return {
        // Like react-native-blob-util's, a task that has its outcome removes the system's record of the download.
        done: record.settled.finally(() => system.delete(record.id)),
        onProgress: (callback) => record.progress.push(callback),
        // Like react-native-blob-util's, cancel makes the system forget the download, and the task reject.
        cancel: () => {
            system.delete(record.id);
            record.fail();
        },
    };
}

const fakeDevice: BackgroundDownloadDevice = {
    start: (id, url, path) => transferOf(systemDownload(id, url, path)),
    list: async () => [...system.values()].map(({ id, url }) => ({ id, url })),
    // Like react-native-blob-util's, a download that has ended gives its outcome at once, and the system forgets it.
    attach: (id) => transferOf(system.get(id)!),
    writeText: (path, text) => files.set(path, text),
    readText: (path) => files.get(path),
    entryNames: (folder) => {
        const names = [...files.keys(), ...folders]
            .filter((path) => path.startsWith(folder + "/"))
            .map((path) => decodeURIComponent(path.substring(folder.length + 1).split("/")[0]));
        return [...new Set(names)];
    },
    ensureFolder: (folder) => folders.add(folder),
    remove: (path) => {
        for (const p of files.keys()) if (p === path || p.startsWith(path + "/")) files.delete(p);
        for (const f of folders) if (f === path || f.startsWith(path + "/")) folders.delete(f);
    },
    move: async (from, to) => {
        files.set(to, files.get(from)!);
        files.delete(from);
    },
};

/** What the download's check saw, and whether it passes the file. */
let checked: string[];
let readable: boolean;

function callbacks(overrides: Partial<DownloadCallbacks> = {}): DownloadCallbacks {
    return {
        onProgress: () => {},
        check: async (downloadedPath) => {
            checked.push(files.get(downloadedPath)!);
            if (!readable) throw new Error("Not a book");
        },
        ...overrides,
    };
}

/** The download that the system runs now, which a test started. */
const only = () => {
    expect(system.size).toBe(1);
    return [...system.values()][0];
};

/** Lets every task that can run, run. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

/** What is left in the downloads folder, which holds nothing once each download has ended. */
const leftInDownloads = () => fakeDevice.entryNames(downloadsFolder);

beforeEach(() => {
    files = new Map([[bookPath, "the old book"]]);
    folders = new Set();
    system = new Map();
    checked = [];
    readable = true;
    downloader = createBookDownloader(fakeDevice);
});

test("a download is handed to the system, into a folder of its own under the book's name, with a note of the page that asked for it", () => {
    void downloader.download({ url, bookPath, sourcePage: "https://bloomlibrary.org/book/1" }, callbacks());
    const { id, path, url: systemUrl } = only();
    expect(systemUrl).toBe(url);
    expect(path).toBe(`${downloadsFolder}/${id}/Spider%20Book.bloompub`);
    expect(JSON.parse(files.get(`${downloadsFolder}/${id}/note.json`)!)).toEqual({
        url,
        sourcePage: "https://bloomlibrary.org/book/1",
    });
});

test("a download reports the system's progress", () => {
    const progress: number[][] = [];
    void downloader.download(
        { url, bookPath },
        callbacks({ onProgress: (written, total) => progress.push([written, total]) })
    );
    only().progress.forEach((report) => report(50, 200));
    expect(progress).toEqual([[50, 200]]);
});

test("a finished download is checked, then replaces the book, and leaves nothing in the downloads folder", async () => {
    const { done } = downloader.download({ url, bookPath }, callbacks());
    only().finish();
    await done;
    expect(checked).toEqual(["the new book"]);
    expect([...files]).toEqual([[bookPath, "the new book"]]);
    expect(leftInDownloads()).toEqual([]);
});

test("a finished download that the check finds cannot be read leaves the earlier copy of the book as it was, and no part of the new one", async () => {
    readable = false;
    const { done } = downloader.download({ url, bookPath }, callbacks());
    only().finish();
    await expect(done).rejects.toThrow("Not a book");
    expect([...files]).toEqual([[bookPath, "the old book"]]);
    expect(leftInDownloads()).toEqual([]);
});

test("a download that fails leaves the earlier copy of the book as it was", async () => {
    const { done } = downloader.download({ url, bookPath }, callbacks());
    only().fail();
    await expect(done).rejects.toThrow();
    expect([...files]).toEqual([[bookPath, "the old book"]]);
    expect(leftInDownloads()).toEqual([]);
});

test("a cancelled download ends, makes the system forget it, and leaves the earlier copy of the book as it was", async () => {
    const { done, cancel } = downloader.download({ url, bookPath }, callbacks());
    cancel();
    await expect(done).rejects.toThrow("Cancelled");
    expect(system.size).toBe(0);
    expect([...files]).toEqual([[bookPath, "the old book"]]);
    expect(leftInDownloads()).toEqual([]);
});

test("a cancelled download ends even when the system's task does not settle", async () => {
    const unsettled: BackgroundDownloadDevice = {
        ...fakeDevice,
        start: () => ({ done: new Promise(() => {}), onProgress: () => {}, cancel: () => {} }),
    };
    const { done, cancel } = createBookDownloader(unsettled).download({ url, bookPath }, callbacks());
    cancel();
    await expect(done).rejects.toThrow("Cancelled");
    expect([...files]).toEqual([[bookPath, "the old book"]]);
});

test("a download cancelled while its check runs leaves the earlier copy of the book as it was", async () => {
    const transfer = downloader.download({ url, bookPath }, callbacks({ check: async () => transfer.cancel() }));
    only().finish();
    await expect(transfer.done).rejects.toThrow("Cancelled");
    expect([...files]).toEqual([[bookPath, "the old book"]]);
    expect(leftInDownloads()).toEqual([]);
});

test("Cancel during a book's check ends the download at once, without waiting for the check to end", async () => {
    const transfer = downloader.download({ url, bookPath }, callbacks({ check: () => new Promise(() => {}) }));
    only().finish();
    await settled();
    transfer.cancel();
    await expect(transfer.done).rejects.toThrow("Cancelled");
    expect([...files]).toEqual([[bookPath, "the old book"]]);
    expect(leftInDownloads()).toEqual([]);
});

test("a download cancelled while its check runs is not found at the next start, though the app stopped before the check ended", async () => {
    const transfer = downloader.download(
        { url, bookPath },
        callbacks({
            // The check is still unzipping the book when the user cancels, and the app then stops.
            check: () => {
                transfer.cancel();
                return new Promise(() => {});
            },
        })
    );
    only().finish();
    await expect(transfer.done).rejects.toThrow("Cancelled");

    expect(await createBookDownloader(fakeDevice).findDownloads()).toEqual([]);
    expect(leftInDownloads()).toEqual([]);
});

/** A download that an earlier run of the app started, which the system still knows of, with a note when `sourcePage` is given. */
function fromEarlierRun(id: string, sourcePage?: string): SystemRecord {
    const record = systemDownload(id, url, `${downloadsFolder}/${id}/Spider%20Book.bloompub`);
    folders.add(`${downloadsFolder}/${id}`);
    if (sourcePage) files.set(`${downloadsFolder}/${id}/note.json`, JSON.stringify({ sourcePage }));
    return record;
}

test("at a start, a download that still runs is found with the page that asked for it, and following it puts the book in place", async () => {
    const record = fromEarlierRun("bl-1", "https://bloomlibrary.org/book/1");
    const found = await downloader.findDownloads();
    expect(found.map(({ url, sourcePage }) => ({ url, sourcePage }))).toEqual([
        { url, sourcePage: "https://bloomlibrary.org/book/1" },
    ]);

    const progress: number[] = [];
    const done = found[0].follow(bookPath, callbacks({ onProgress: (written) => progress.push(written) })).done;
    record.progress.forEach((report) => report(10, 100));
    record.finish();
    await done;
    expect(progress).toEqual([10]);
    expect([...files]).toEqual([[bookPath, "the new book"]]);
    expect(leftInDownloads()).toEqual([]);
});

test("at a start, a download that ended while the app was not running is found, checked and put in place", async () => {
    fromEarlierRun("bl-1", "https://bloomlibrary.org/book/1").finish();
    const [found] = await downloader.findDownloads();
    await found.follow(bookPath, callbacks()).done;
    expect(checked).toEqual(["the new book"]);
    expect([...files]).toEqual([[bookPath, "the new book"]]);
});

test("a download that the system still runs but whose note is gone, as after a Cancel that the app stopped before the system took, is stopped, not followed", async () => {
    fromEarlierRun("bl-1");
    expect(await downloader.findDownloads()).toEqual([]);
    expect(system.size).toBe(0);
    expect(leftInDownloads()).toEqual([]);
});

test("a download that failed while the app was not running is found and fails as it is followed, leaving the earlier copy of the book as it was", async () => {
    fromEarlierRun("bl-1", "https://bloomlibrary.org/book/1").fail();
    const found = await downloader.findDownloads();
    expect(found.map(({ url, sourcePage }) => ({ url, sourcePage }))).toEqual([
        { url, sourcePage: "https://bloomlibrary.org/book/1" },
    ]);
    await expect(found[0].follow(bookPath, callbacks()).done).rejects.toThrow();
    expect([...files]).toEqual([[bookPath, "the old book"]]);
    expect(leftInDownloads()).toEqual([]);
});

test("findDownloads does not follow a second time a download that this run of the app follows", async () => {
    void downloader.download({ url, bookPath }, callbacks());
    expect(await downloader.findDownloads()).toEqual([]);
    // Nor one that an earlier findDownloads found.
    fromEarlierRun("bl-earlier", "https://bloomlibrary.org/book/1");
    expect(await downloader.findDownloads()).toHaveLength(1);
    expect(await downloader.findDownloads()).toEqual([]);
});

test("findDownloads deletes what downloads left that will not end, and keeps the files of those that still run", async () => {
    void downloader.download({ url, bookPath }, callbacks());
    const { id } = only();
    fromEarlierRun("bl-earlier", "https://bloomlibrary.org/book/1");
    // Left by a download that the system no longer knows of.
    files.set(`${downloadsFolder}/bl-gone/Moon.bloompub`, "part of a book");
    files.set(`${downloadsFolder}/bl-gone/note.json`, "{}");
    // Left by a download of an earlier version of the app, which downloaded without the system.
    files.set(`${downloadsFolder}/7.bloompub`, "part of a book");

    await downloader.findDownloads();
    expect(leftInDownloads().sort()).toEqual(["bl-earlier", id].sort());
});

test("a download whose note cannot be written rejects, hands nothing to the system and leaves no folder", async () => {
    const fullDisk = createBookDownloader({
        ...fakeDevice,
        writeText: () => {
            throw new Error("The disk is full");
        },
    });
    await expect(fullDisk.download({ url, bookPath }, callbacks()).done).rejects.toThrow("The disk is full");
    expect(system.size).toBe(0);
    expect(leftInDownloads()).toEqual([]);
});

test("a book whose whole file arrived, but which the app stopped before checking it, is found at the next start though the system has forgotten it", async () => {
    // The system hands over the file and forgets the download, and the app stops before its check begins.
    const id = "bl-earlier";
    files.set(`${downloadsFolder}/${id}/note.json`, JSON.stringify({ url, sourcePage: "https://bloomlibrary.org/book/1" }));
    files.set(`${downloadsFolder}/${id}/Spider%20Book.bloompub`, "the new book");

    const nextStart = createBookDownloader(fakeDevice);
    const found = await nextStart.findDownloads();
    expect(found.map(({ url, sourcePage }) => ({ url, sourcePage }))).toEqual([
        { url, sourcePage: "https://bloomlibrary.org/book/1" },
    ]);
    await found[0].follow(bookPath, callbacks()).done;
    expect(checked).toEqual(["the new book"]);
    expect([...files]).toEqual([[bookPath, "the new book"]]);
});

// The check is unzipping the book when the app stops, by a swipe away or because the check itself crashed it.
const checkCutOff = () => new Promise<void>(() => {});

test("a book whose check was running when the app stopped is checked again at the next start, and then takes its place", async () => {
    void downloader.download({ url, bookPath }, callbacks({ check: checkCutOff }));
    only().finish();
    await settled();
    expect(system.size).toBe(0);

    const found = await createBookDownloader(fakeDevice).findDownloads();
    expect(found.map((f) => f.url)).toEqual([url]);
    await found[0].follow(bookPath, callbacks()).done;
    expect(checked).toEqual(["the new book"]);
    expect([...files]).toEqual([[bookPath, "the new book"]]);
    expect(leftInDownloads()).toEqual([]);
});

test("a book whose check was cut off twice fails at the next start without a third check, and leaves the earlier copy as it was", async () => {
    void downloader.download({ url, bookPath }, callbacks({ check: checkCutOff }));
    only().finish();
    await settled();
    const [found] = await createBookDownloader(fakeDevice).findDownloads();
    void found.follow(bookPath, callbacks({ check: checkCutOff }));
    await settled();

    const again = await createBookDownloader(fakeDevice).findDownloads();
    expect(again.map((f) => f.url)).toEqual([url]);
    await expect(again[0].follow(bookPath, callbacks()).done).rejects.toThrow();
    expect(checked).toEqual([]);
    expect(leftInDownloads()).toEqual([]);
    expect([...files]).toEqual([[bookPath, "the old book"]]);
    expect(await createBookDownloader(fakeDevice).findDownloads()).toEqual([]);
});

test("at a start, what a download left before its whole file arrived is deleted, not followed, once the system has forgotten it", async () => {
    void downloader.download({ url, bookPath }, callbacks());
    const { id } = only();
    system.clear();
    expect(await createBookDownloader(fakeDevice).findDownloads()).toEqual([]);
    expect(leftInDownloads()).not.toContain(id);
});

test("a found download that is discarded stops, and leaves nothing for the next start", async () => {
    fromEarlierRun("bl-1", "https://bloomlibrary.org/book/1");
    const [found] = await downloader.findDownloads();
    found.discard();
    expect(system.size).toBe(0);
    expect(leftInDownloads()).toEqual([]);
    expect(await createBookDownloader(fakeDevice).findDownloads()).toEqual([]);
});
