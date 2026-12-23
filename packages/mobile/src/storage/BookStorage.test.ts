import { afterEach, expect, test, vi } from "vite-plus/test";

const { copies, unzipped, unzippedAssets, extracted, deleted, texts, listings, brokenZips, sdFiles } = vi.hoisted(() => ({
    copies: [] as string[],
    unzipped: [] as string[],
    // The content:// files unzipped through Android's content resolver.
    unzippedAssets: [] as string[],
    // The book and shelf files on an SD card.
    sdFiles: [] as string[],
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
        get exists() {
            return texts.has(this.uri);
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
        create() {}
        get exists() {
            return listings.has(this.uri);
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
    unzipAssets: async (from: string, to: string) => {
        unzippedAssets.push(from);
        extracted.push(to);
        return to.replace(/^file:\/\//, "");
    },
}));
// The module that reads a zip in place, which only Android has.
const native = vi.hoisted(() => ({ module: null as unknown }));
vi.mock("../util/bloomReaderAndroid", () => ({
    get bloomReaderAndroid() {
        return native.module;
    },
}));
afterEach(() => {
    native.module = null;
});
vi.mock("./sdCard", () => ({ sdCardBooks: { files: () => sdFiles } }));

const {
    bookInstanceIdOf,
    checkBookFile,
    deleteBooksAndShelves,
    getBookFolderFiles,
    importBookFile,
    importShelfFile,
    OPEN_BOOK_DIR,
    openBookForReading,
    thumbnailName,
} = await import(
    "./BookStorage"
);

test.each([
    ["My%20Book%20%2520.bloompub", "My Book %20.bloompub"],
    ["%E0%A6%AC%E0%A6%87.bloompub", "বই.bloompub"],
    ["100%.bloompub", "100%.bloompub"],
])("the book at the URL %s is unzipped from the path that it names, without a copy", async (encoded, name) => {
    copies.length = 0;
    await openBookForReading(`file:///documents/Books/${encoded}`);
    expect(unzipped.at(-1)).toBe(`file:///documents/Books/${name}`);
    expect(copies).toEqual([]);
});

test("a book whose URL has percent signs is read in a folder of the cache whose name has none", async () => {
    extracted.length = 0;
    await importBookFile("file:///documents/Books/The%20Moon.bloompub");
    expect(extracted).toEqual([expect.stringMatching(/^file:\/\/\/cache\/[^%/]+\/$/)]);
});

/** Android's zip reader, over books given as their files' texts. */
function androidWith(books: Record<string, Record<string, string>>, damaged: string[] = []) {
    const saved = new Map<string, string>();
    native.module = {
        zipEntryNames: async (path: string) => Object.keys(books[path]),
        zipEntryText: async (path: string, name: string) => books[path][name] ?? null,
        saveZipEntry: async (path: string, name: string, to: string) => void saved.set(to, books[path][name]),
        checkZip: async (path: string) => {
            if (damaged.includes(path)) throw new Error("A file in the zip is damaged.");
        },
    };
    return saved;
}

test("on Android a book is checked and imported without unzipping it", async () => {
    const path = "file:///documents/Books/Owl%201.bloompub";
    const saved = androidWith({
        [path]: {
            "images/thumbnail.png": "another picture",
            "Owl.htm": '<span class="audio-sentence" id="a">Hoo</span>',
            "meta.json": JSON.stringify({ title: "Owl", bookInstanceId: "owl-1" }),
            "thumbnail.png": "picture",
            "audio/a.mp3": "sound",
        },
    });
    unzipped.length = 0;

    await expect(checkBookFile(path, "file:///cache/import/1/unzipped/")).resolves.toBe("owl-1");
    await expect(bookInstanceIdOf(path, "file:///cache/import/1/id/")).resolves.toBe("owl-1");
    const { book } = await importBookFile(path);

    expect(book.features).toContain("talkingBook");
    expect([...saved]).toEqual([[book.thumbPath, "picture"]]);
    expect(unzipped).toEqual([]);
});

test.each([
    [["thumbnail.jpg"], "thumbnail.jpg"],
    [["thumbnail.jpg", "thumbnail.png"], "thumbnail.png"],
    [["thumbnail.html", "thumbnail.svg", "images/thumbnail.png"], undefined],
])("of a book's files %s, its thumbnail is %s", async (names, thumbnail) => {
    const path = "file:///documents/Books/Owl.bloompub";
    const files = Object.fromEntries(names.map((name) => [name, name]));
    const saved = androidWith({ [path]: { "Owl.htm": "", ...files } });
    const { book } = await importBookFile(path);
    expect([...saved]).toEqual(thumbnail ? [[book.thumbPath, thumbnail]] : []);
});

test("on Android a book is refused when a file in it is damaged, or its only HTML file is in a folder", async () => {
    const damaged = "file:///cache/import/1/Damaged.bloompub";
    const noHtml = "file:///cache/import/1/NoHtml.bloompub";
    androidWith({ [damaged]: { "Owl.htm": "" }, [noHtml]: { "activities/Owl.htm": "" } }, [damaged]);
    await expect(checkBookFile(damaged, "")).rejects.toThrow("damaged");
    await expect(checkBookFile(noHtml, "")).rejects.toThrow("HTML");
});

test("on Android a book with a damaged file is not imported, and saves no thumbnail", async () => {
    const damaged = "file:///documents/Books/Damaged.bloompub";
    const saved = androidWith({ [damaged]: { "Owl.htm": "", "thumbnail.png": "picture" } }, [damaged]);
    await expect(importBookFile(damaged)).rejects.toThrow("damaged");
    expect(saved.size).toBe(0);
});

test("on Android a book on an SD card, at a content:// URI, is unzipped once, through the content resolver", async () => {
    androidWith({});
    unzippedAssets.length = 0;
    await importBookFile(SD_BOOK);
    expect(unzippedAssets).toEqual([SD_BOOK]);
});

test.each([
    ["has no allTitles", JSON.stringify({ tags: [] })],
    ["is not JSON", "{"],
    ["is missing", undefined],
])("a book whose meta.json %s is imported, named by its file, and leaves no unzipped copy in the cache", async (_, json) => {
    const folder = "file:///cache/No_Titles.bloompub_FILES/";
    texts.delete(`${folder}/meta.json`);
    if (json !== undefined) texts.set(`${folder}/meta.json`, json);

    const { book } = await importBookFile("file:///documents/Books/No_Titles.bloompub");

    expect(book).toMatchObject({ title: "No_Titles", allTitles: {} });
    expect(extracted).toContain(folder);
    expect(deleted).toContain(folder);
});

test("deleting a book deletes the unpacked copy of the book opened last", async () => {
    const path = "file:///documents/Books/Opened.bloompub";
    await openBookForReading(path);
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

test("a book with the .htm file that opening a book looks for is accepted, even with no meta.json, and is unzipped only into the folder given", async () => {
    const folder = "file:///cache/import/2/unzipped/";
    listings.set(folder, ["book.htm"]);
    extracted.length = 0;
    await expect(checkBookFile("file:///cache/import/2/Good.bloompub", folder)).resolves.toBeUndefined();
    expect(extracted).toEqual([folder]);
    expect(deleted).toContain(folder);
});

test("checking a book gives the bookInstanceId in its meta.json", async () => {
    const folder = "file:///cache/import/3/unzipped/";
    listings.set(folder, ["book.htm"]);
    texts.set(`${folder}/meta.json`, JSON.stringify({ bookInstanceId: "owl-1" }));
    await expect(checkBookFile("file:///cache/import/3/Owl.bloompub", folder)).resolves.toBe("owl-1");
});

test("a book that fails partway through unzipping leaves none of its files in the cache", async () => {
    const book = "file:///documents/Books/Damaged.bloompub";
    brokenZips.add(book);
    await expect(importBookFile(book)).rejects.toThrow("damaged");
    expect(deleted).toContain("file:///cache/Damaged.bloompub_FILES/");
});

const SD_BOOK =
    "content://com.android.externalstorage.documents/tree/1DE5-2C02%3ABloomExternal/document/1DE5-2C02%3ABloomExternal%2FBirds%2FThe%20Owl.bloompub";

test("a book on an SD card is unzipped from where it lies, through its content:// URI, without a copy", async () => {
    copies.length = 0;
    await openBookForReading(SD_BOOK);
    expect(unzippedAssets).toContain(SD_BOOK);
    expect(copies).toEqual([]);
});

test("a book on an SD card is read into a folder of the cache whose name has no percent signs", async () => {
    extracted.length = 0;
    await importBookFile(SD_BOOK).catch(() => {});
    expect(extracted).toHaveLength(1);
    expect(extracted[0]).toMatch(/^file:\/\/\/cache\/[^%/]+\/$/);
});

test.each([
    ["on an SD card", (name: string) => SD_BOOK.replace("The%20Owl", encodeURIComponent(name))],
    ["in the books folder", (name: string) => `file:///data/user/0/org.sil.bloom.reader/files/Books/${name}.bloompub`],
])("the thumbnail of a book %s has a short name of its own, without folders", (_where, book) => {
    const long = "গ্রামের ছোট ছেলেমেয়েদের জন্য রঙিন ছবিসহ বনের পশুপাখির গল্প";
    expect(thumbnailName(book(long))).toMatch(/^\w+$/);
    expect(new TextEncoder().encode(thumbnailName(book(long))).length).toBeLessThan(40);
    expect(thumbnailName(book("কাক"))).not.toBe(thumbnailName(book("বাঘ")));
});

test("the books folder's files come first, then the SD card's", async () => {
    listings.set("file:///documents/Books", ["Moon.bloompub", "notes.txt"]);
    sdFiles.push(SD_BOOK);
    await expect(getBookFolderFiles()).resolves.toEqual(["file:///documents/Books/Moon.bloompub", SD_BOOK]);
    sdFiles.length = 0;
});

test("a book's bookInstanceId is read from its meta.json, and is none when the book has none or cannot be unzipped", async () => {
    const folder = "file:///cache/import/9/id/";
    texts.set(`${folder}/meta.json`, JSON.stringify({ bookInstanceId: "owl-1" }));
    await expect(bookInstanceIdOf("file:///documents/Books/Owl.bloompub", folder)).resolves.toBe("owl-1");
    expect(deleted).toContain(folder);

    texts.delete(`${folder}/meta.json`);
    await expect(bookInstanceIdOf("file:///documents/Books/Owl.bloompub", folder)).resolves.toBeUndefined();

    brokenZips.add("file:///documents/Books/Broken.bloompub");
    await expect(bookInstanceIdOf("file:///documents/Books/Broken.bloompub", folder)).resolves.toBeUndefined();
});
