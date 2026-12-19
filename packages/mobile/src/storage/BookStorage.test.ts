import { expect, test, vi } from "vite-plus/test";

const { copies, unzipped, extracted, deleted, texts, listings } = vi.hoisted(() => ({
    copies: [] as string[],
    unzipped: [] as string[],
    extracted: [] as string[],
    deleted: [] as string[],
    texts: new Map<string, string>(),
    listings: new Map<string, string[]>(),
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
            return (listings.get(this.uri) ?? []).map((name) => ({ name }));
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
    checkBookFile,
    deleteBooksAndShelves,
    importBookFile,
    importShelfFile,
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

test("deleting a book deletes the unpacked copy of the book opened last", async () => {
    const path = "file:///documents/Books/Opened.bloompub";
    await safeOpenBookForReading(path);
    // Only what the delete below does.
    deleted.length = 0;

    deleteBooksAndShelves([
        { filepath: path, title: "Opened", allTitles: {}, features: [], modifiedAt: 1 },
    ]);

    expect(deleted).toContain(OPEN_BOOK_DIR);
});
test("a shelf file without an id is not imported, so it cannot keep the collection from the frontend", async () => {
    texts.set("file:///Books/Bad.bloomshelf", JSON.stringify({ label: [{ en: "Bad" }], color: "ffcc00" }));
    await expect(importShelfFile("file:///Books/Bad.bloomshelf")).rejects.toThrow();
    texts.set("file:///Books/Good.bloomshelf", JSON.stringify({ id: "good", label: [{ en: "Good" }], color: "ffcc00" }));
    expect(await importShelfFile("file:///Books/Good.bloomshelf")).toMatchObject({
        id: "good",
        filepath: "file:///Books/Good.bloomshelf",
    });
});

test("a book is accepted only when it has the .htm file that opening a book looks for, and its unzipped copy is deleted", async () => {
    const meta = JSON.stringify({ title: "T", allTitles: JSON.stringify({ en: "T" }) });
    const htmlOnly = "file:///cache/HtmlOnly.bloompub_FILES/";
    texts.set(`${htmlOnly}/meta.json`, meta);
    listings.set(htmlOnly, ["meta.json", "book.html"]);
    await expect(checkBookFile("file:///cache/import/1/HtmlOnly.bloompub")).rejects.toThrow("HTML");
    expect(deleted).toContain(htmlOnly);

    const good = "file:///cache/Good.bloompub_FILES/";
    texts.set(`${good}/meta.json`, meta);
    listings.set(good, ["meta.json", "book.htm"]);
    await expect(checkBookFile("file:///cache/import/1/Good.bloompub")).resolves.toBeUndefined();
    expect(deleted).toContain(good);
});
