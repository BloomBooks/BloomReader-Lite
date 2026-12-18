import { beforeEach, expect, test, vi } from "vite-plus/test";

// A fake file system: each path holds a string.
const { files, outcome } = vi.hoisted(() => ({
    files: new Map<string, string>(),
    outcome: { of: "complete" as "complete" | "fail" | "pause" },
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
            return {
                downloadAsync: async () => {
                    // Like Expo's on Android, the download writes to its destination as the bytes arrive.
                    files.set(destination.uri, "part of the new book");
                    if (outcome.of === "fail")
                        throw new Error("The connection was lost");
                    if (outcome.of === "pause") return null;
                    files.set(destination.uri, "the new book");
                    return destination;
                },
            };
        }
    }
    class Directory {}
    const Paths = {
        cache: { uri: "file:///cache" },
        document: { uri: "file:///documents" },
        info: (path: string) => ({
            exists: files.has(path),
            isDirectory: false,
        }),
    };
    return { File, Directory, Paths };
});
vi.mock("expo-asset", () => ({ Asset: {} }));
vi.mock("react-native", () => ({
    Platform: { OS: "android" },
    ToastAndroid: {},
}));

const { downloadBookFile } = await import("./downloadBook");

const bookPath = "file:///documents/Books/Spider.bloompub";

function download(result: typeof outcome.of) {
    outcome.of = result;
    return downloadBookFile(
        "https://example.org/Spider.bloompub",
        bookPath,
        () => {},
        () => {}
    );
}

beforeEach(() => {
    files.clear();
    files.set(bookPath, "the old book");
});

test("a finished download replaces the book, and leaves no other file", async () => {
    expect(await download("complete")).toBe(true);
    expect([...files]).toEqual([[bookPath, "the new book"]]);
});

test("a download that fails part way leaves the earlier copy of the book as it was", async () => {
    await expect(download("fail")).rejects.toThrow();
    expect([...files]).toEqual([[bookPath, "the old book"]]);
});

test("a paused download leaves the book as it was", async () => {
    expect(await download("pause")).toBe(false);
    expect([...files]).toEqual([[bookPath, "the old book"]]);
});
