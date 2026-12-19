import { expect, test, vi } from "vite-plus/test";

const { copies, unzipped, deleted } = vi.hoisted(() => ({
    copies: [] as string[],
    unzipped: [] as string[],
    deleted: [] as string[],
}));

vi.mock("expo-file-system", () => {
    class File {
        uri: string;
        constructor(...parts: string[]) {
            this.uri = parts.join("/");
        }
        async copy(destination: File) {
            copies.push(destination.uri);
        }
        delete() {
            deleted.push(this.uri);
        }
        async base64() {
            return `base64 of ${this.uri}`;
        }
    }
    class Directory extends File {}
    const Paths = {
        cache: { uri: "file:///cache" },
        document: { uri: "file:///documents" },
        info: (path: string) => ({
            exists: copies.includes(path) && !deleted.includes(path),
            isDirectory: false,
        }),
    };
    return { File, Directory, Paths };
});
vi.mock("expo-asset", () => ({ Asset: {} }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" }, ToastAndroid: {} }));
vi.mock("react-native-zip-archive", () => ({
    unzip: async (from: string, to: string) => {
        // Yield, so that a second copy could overwrite the first while it is being unzipped.
        await new Promise((resolve) => setTimeout(resolve, 0));
        unzipped.push(from);
        return to;
    },
}));

const { safeOpenBookForReading, thumbnailUrl } = await import("./BookStorage");

test("books with percent signs in their paths are copied to temporary files of their own, which are then deleted", async () => {
    await Promise.all([
        safeOpenBookForReading("file:///documents/Books/Spider%2C%20Spider.bloompub"),
        safeOpenBookForReading("file:///documents/Books/The%20Moon.bloompub"),
    ]);

    expect(new Set(copies).size).toBe(2);
    expect([...unzipped].sort()).toEqual([...copies].sort());
    expect([...deleted].sort()).toEqual([...copies].sort());
});

test("a thumbnail's URL is a data: URL of the file, with the type from its extension in lower case", async () => {
    await expect(thumbnailUrl("file:///documents/thumbs/Moon.JPG")).resolves.toBe(
        "data:image/jpg;base64,base64 of file:///documents/thumbs/Moon.JPG"
    );
});
