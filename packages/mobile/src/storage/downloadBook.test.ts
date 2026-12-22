import { beforeEach, expect, test, vi } from "vite-plus/test";

// A fake file system: each path holds a string.
const { files, outcome } = vi.hoisted(() => ({
    files: new Map<string, string>(),
    outcome: { of: "complete" as "complete" | "fail" | "pause" | "cancel" | "cancel unsettled" },
}));

vi.mock("expo-file-system", () => {
    class File {
        uri: string;
        constructor(...parts: string[]) {
            this.uri = parts.join("/");
        }
        // Like Expo's, a move changes this file's uri to the destination.
        async move(destination: File) {
            files.set(destination.uri, files.get(this.uri)!);
            files.delete(this.uri);
            this.uri = destination.uri;
        }
        delete() {
            files.delete(this.uri);
        }
        static createDownloadTask(_url: string, destination: File) {
            let cancelled = () => {};
            return {
                // Like Expo's, cancel makes downloadAsync reject.
                cancel: () => cancelled(),
                downloadAsync: async () => {
                    // Like Expo's on Android, the download writes to its destination as the bytes arrive.
                    files.set(destination.uri, "part of the new book");
                    if (outcome.of === "fail")
                        throw new Error("The connection was lost");
                    if (outcome.of === "cancel") {
                        await new Promise<void>((resolve) => (cancelled = resolve));
                        throw new Error("Cancelled");
                    }
                    // Like Expo 58.0.17 on Android when it sees the cancel between two reads: it never settles.
                    if (outcome.of === "cancel unsettled")
                        return new Promise(() => {});
                    if (outcome.of === "pause") return null;
                    files.set(destination.uri, "the new book");
                    return destination;
                },
            };
        }
    }
    class Directory {
        uri: string;
        constructor(uri: string) {
            this.uri = uri;
        }
        create() {}
        delete() {
            for (const path of files.keys())
                if (path.startsWith(this.uri + "/")) files.delete(path);
        }
    }
    const Paths = {
        cache: { uri: "file:///cache" },
        document: { uri: "file:///documents" },
        info: (path: string) => {
            const isDirectory = [...files.keys()].some((p) =>
                p.startsWith(path + "/")
            );
            return { exists: files.has(path) || isDirectory, isDirectory };
        },
    };
    return { File, Directory, Paths };
});
vi.mock("expo-asset", () => ({ Asset: {} }));
vi.mock("react-native", () => ({
    Platform: { OS: "android" },
    ToastAndroid: {},
}));

import { downloadBookFile, emptyDownloadsFolder } from "./downloadBook";

const bookPath = "file:///documents/Books/Spider.bloompub";

/** What the download's check saw, and whether it passes the file. */
let checked: string[];
let readable: boolean;
const check = async (downloadedPath: string) => {
    checked.push(files.get(downloadedPath)!);
    if (!readable) throw new Error("Not a book");
};

async function download(result: typeof outcome.of) {
    outcome.of = result;
    return downloadBookFile(
        "https://example.org/Spider.bloompub",
        bookPath,
        () => {},
        () => {},
        check
    );
}

beforeEach(() => {
    checked = [];
    readable = true;
    files.clear();
    files.set(bookPath, "the old book");
});

test("a finished download is checked, then replaces the book, and leaves no other file", async () => {
    expect(await download("complete")).toBe(true);
    expect(checked).toEqual(["the new book"]);
    expect([...files]).toEqual([[bookPath, "the new book"]]);
});

test("a finished download that the check finds cannot be read leaves the earlier copy of the book as it was, and no part of the new one", async () => {
    readable = false;
    await expect(download("complete")).rejects.toThrow("Not a book");
    expect([...files]).toEqual([[bookPath, "the old book"]]);
});

test("a download that fails part way leaves the earlier copy of the book as it was", async () => {
    await expect(download("fail")).rejects.toThrow();
    expect([...files]).toEqual([[bookPath, "the old book"]]);
});

test.each(["cancel", "cancel unsettled"] as const)(
    "a cancelled download (%s) ends, and leaves the earlier copy of the book as it was, and no part of the new one",
    async (cancel) => {
        outcome.of = cancel;
        const done = downloadBookFile(
            "https://example.org/Spider.bloompub",
            bookPath,
            () => {},
            (task) => setTimeout(() => task.cancel(), 0),
            check
        );
        await expect(done).rejects.toThrow("Cancelled");
        expect([...files]).toEqual([[bookPath, "the old book"]]);
    }
);

test("a download cancelled while its check runs leaves the earlier copy of the book as it was", async () => {
    let cancel = () => {};
    outcome.of = "complete";
    const done = downloadBookFile(
        "https://example.org/Spider.bloompub",
        bookPath,
        () => {},
        (task) => (cancel = task.cancel),
        async (downloadedPath) => {
            cancel();
            await check(downloadedPath);
        }
    );
    await expect(done).rejects.toThrow("Cancelled");
    expect([...files]).toEqual([[bookPath, "the old book"]]);
});

test("a paused download leaves the book as it was", async () => {
    expect(await download("pause")).toBe(false);
    expect([...files]).toEqual([[bookPath, "the old book"]]);
});

test("emptying the downloads folder removes what a download left when the app stopped in the middle of it", () => {
    files.set("file:///documents/bl-downloads/7.bloompub", "part of a book");
    emptyDownloadsFolder();
    expect([...files]).toEqual([[bookPath, "the old book"]]);
});
