import { expect, test, vi } from "vite-plus/test";

const { copies, unzipped, extracted, deleted, texts, listings, brokenZips } = vi.hoisted(() => ({
    copies: [] as string[],
    unzipped: [] as string[],
    extracted: [] as string[],
    deleted: [] as string[],
    texts: new Map<string, string>(),
    // The names in each folder; a name that ends in "/" is a folder.
    listings: new Map<string, string[]>(),
    // Zips that fail partway through unzipping.
    brokenZips: new Set<string>(),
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
        get name() {
            return this.uri.slice(this.uri.lastIndexOf("/") + 1);
        }
    }
    // Not a File, as in expo-file-system.
    class Directory {
        uri: string;
        constructor(...parts: string[]) {
            this.uri = parts.join("/");
        }
        delete() {
            deleted.push(this.uri);
        }
        list() {
            return (listings.get(this.uri) ?? []).map((name) =>
                name.endsWith("/") ? new Directory(this.uri, name.slice(0, -1)) : new File(this.uri, name)
            );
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
        if (brokenZips.has(from)) throw new Error("The zip is damaged.");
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

test.each([
    ["an .html file", ["meta.json", "book.html"]],
    ["a folder named .htm", ["meta.json", "book.htm/"]],
])("a book with %s and no .htm file is refused, and the folder it was unzipped into is deleted", async (_, names) => {
    const folder = "file:///cache/import/1/unzipped/";
    texts.set(`${folder}/meta.json`, JSON.stringify({ allTitles: JSON.stringify({ en: "T" }) }));
    listings.set(folder, names);
    await expect(checkBookFile("file:///cache/import/1/Moon.bloompub", folder)).rejects.toThrow("HTML");
    expect(extracted).toContain(folder);
    expect(deleted).toContain(folder);
});

test("a book with the .htm file that opening a book looks for is accepted, and is unzipped only into the folder given", async () => {
    const folder = "file:///cache/import/2/unzipped/";
    texts.set(`${folder}/meta.json`, JSON.stringify({ allTitles: JSON.stringify({ en: "T" }) }));
    listings.set(folder, ["meta.json", "book.htm"]);
    extracted.length = 0;
    await expect(checkBookFile("file:///cache/import/2/Good.bloompub", folder)).resolves.toBeUndefined();
    expect(extracted).toEqual([folder]);
    expect(deleted).toContain(folder);
});

test("a book that fails partway through unzipping leaves none of its files in the cache", async () => {
    const book = "file:///documents/Books/Damaged.bloompub";
    brokenZips.add(book);
    await expect(importBookFile(book)).rejects.toThrow("damaged");
    expect(deleted).toContain("file:///cache/Damaged.bloompub_FILES/");
});
