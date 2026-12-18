import { beforeEach, expect, test, vi } from "vite-plus/test";

// A fake file system: each path holds a string.
const { files, download } = vi.hoisted(() => ({
    files: new Map<string, string>(),
    download: { result: "complete" as "complete" | "fail" | "pause" },
}));

vi.mock("expo-file-system", () => {
    class File {
        uri: string;
        constructor(...parts: string[]) {
            this.uri = parts.join("/");
        }
        async copy(destination: File) {
            files.set(destination.uri, files.get(this.uri)!);
        }
        delete() {
            files.delete(this.uri);
        }
        static createDownloadTask(_url: string, destination: File) {
            return {
                downloadAsync: async () => {
                    // Like Expo's, the download writes to its destination as the bytes arrive.
                    files.set(destination.uri, "part of the new book");
                    if (download.result === "fail") throw new Error("The connection was lost");
                    if (download.result === "pause") return null;
                    files.set(destination.uri, "the new book");
                    return destination;
                },
            };
        }
    }
    class Directory {
        create() {}
        delete() {}
    }
    const Paths = {
        cache: { uri: "file:///cache" },
        document: { uri: "file:///documents" },
        info: (path: string) => ({ exists: files.has(path), isDirectory: false }),
    };
    return { File, Directory, Paths };
});
vi.mock("expo-asset", () => ({ Asset: {} }));
vi.mock("react-native", () => ({ Platform: { OS: "android" }, ToastAndroid: {} }));

const { downloadBookFile } = await import("./downloadBook");

const bookPath = "file:///documents/Books/Spider.bloompub";
const doNothing = () => {};

beforeEach(() => {
    files.clear();
    files.set(bookPath, "the old book");
});

test("a finished download replaces the book, and leaves no other file", async () => {
    download.result = "complete";
    expect(
        await downloadBookFile("https://x/Spider.bloompub", bookPath, doNothing, doNothing),
    ).toBe(true);
    expect([...files]).toEqual([[bookPath, "the new book"]]);
});

test("a download that fails part way leaves the earlier copy of the book as it was", async () => {
    download.result = "fail";
    await expect(
        downloadBookFile("https://x/Spider.bloompub", bookPath, doNothing, doNothing),
    ).rejects.toThrow();
    expect([...files]).toEqual([[bookPath, "the old book"]]);
});

test("a paused download leaves the book as it was", async () => {
    download.result = "pause";
    expect(
        await downloadBookFile("https://x/Spider.bloompub", bookPath, doNothing, doNothing),
    ).toBe(false);
    expect([...files]).toEqual([[bookPath, "the old book"]]);
});
