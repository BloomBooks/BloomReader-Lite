import { expect, test, vi } from "vite-plus/test";

const { copies, unzipped, extracted, deleted, texts } = vi.hoisted(() => ({
    copies: [] as string[],
    unzipped: [] as string[],
    extracted: [] as string[],
    deleted: [] as string[],
    texts: new Map<string, string>(),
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
        async text() {
            return texts.get(this.uri) ?? "";
        }
        info() {
            return { exists: true, modificationTime: 1 };
        }
    }
    class Directory extends File {
        list() {
            return [];
        }
    }
    const Paths = {
        cache: { uri: "file:///cache" },
        document: { uri: "file:///documents" },
        info: (path: string) => ({
            exists:
                (copies.includes(path) || extracted.includes(path)) &&
                !deleted.includes(path),
            isDirectory: extracted.includes(path),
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
        extracted.push(to);
        // Like react-native-zip-archive, gives the folder as a path, not a URL.
        return to.replace(/^file:\/\//, "");
    },
}));

const {
    deleteBooksAndShelves,
    importBookFile,
    OPEN_BOOK_DIR,
    safeOpenBookForReading,
    thumbnailUrl,
} = await import(
    "./BookStorage"
);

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

test("a book that cannot be read is not imported, and leaves no unzipped copy in the cache", async () => {
    const folder = "file:///cache/Broken.bloompub_FILES/";
    texts.set(`${folder}/meta.json`, JSON.stringify({ title: "No allTitles" }));

    await expect(
        importBookFile("file:///documents/Books/Broken.bloompub")
    ).rejects.toThrow("allTitles");

    expect(extracted).toContain(folder);
    expect(deleted).toContain(folder);
});

test("deleting a book deletes its unpacked copy only when it is the book that was opened", async () => {
    const book = (name: string) => ({
        filepath: `file:///documents/Books/${name}.bloompub`,
        title: name,
        allTitles: {},
        features: [],
        modifiedAt: 1,
    });
    await safeOpenBookForReading(book("Opened").filepath);
    // Only what the deletes below do.
    deleted.length = 0;

    deleteBooksAndShelves([book("Other")]);
    expect(deleted).not.toContain(OPEN_BOOK_DIR);

    deleteBooksAndShelves([book("Opened")]);
    expect(deleted).toContain(OPEN_BOOK_DIR);
});