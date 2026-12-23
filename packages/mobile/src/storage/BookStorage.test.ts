import { afterEach, expect, test, vi } from "vite-plus/test";

const { copies, unzippedAssets, extracted, deleted, texts, listings, brokenZips, sdFiles } = vi.hoisted(() => ({
    copies: [] as string[],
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
    unzipAssets: async (from: string, to: string) => {
        unzippedAssets.push(from);
        extracted.push(to);
        if (brokenZips.has(from)) throw new Error("The zip is damaged.");
        // Like react-native-zip-archive, gives the folder as a path, not a URL.
        return to.replace(/^file:\/\//, "");
    },
}));

/** What the module that reads zips does, over books given as their files' texts. */
const zips = vi.hoisted(() => ({
    books: {} as Record<string, Record<string, string>>,
    damaged: [] as string[],
    saved: new Map<string, string>(),
    /** What was opened and closed, in order. */
    opened: [] as string[],
}));
vi.mock("./bookZip", () => {
    const filesOf = (path: string) => {
        if (!zips.books[path]) throw new Error(`${path} is not a zip.`);
        return zips.books[path];
    };
    return {
        bookZip: {
            zipEntryNames: async (path: string) => Object.keys(filesOf(path)),
            zipEntryText: async (path: string, name: string) => filesOf(path)[name] ?? null,
            saveZipEntry: async (path: string, name: string, to: string) => void zips.saved.set(to, filesOf(path)[name]),
            checkZip: async (path: string) => {
                if (zips.damaged.includes(path)) throw new Error("A file in the zip is damaged.");
            },
            openBook: async (path: string, folder: string) => {
                zips.opened.push(`${path} in ${folder}`);
                return Object.keys(filesOf(path));
            },
            closeBook: async () => void zips.opened.push("closed"),
        },
    };
});
/** Puts these books on the phone, and gives the files saved from them. */
function withBooks(books: Record<string, Record<string, string>>, damaged: string[] = []) {
    Object.assign(zips, { books, damaged, opened: [] });
    zips.saved.clear();
    return zips.saved;
}
afterEach(() => void withBooks({}));
vi.mock("./sdCard", () => ({ sdCardBooks: { files: () => sdFiles } }));

const OPEN_BOOK_FOLDER = "file:///cache/currentbook";
const {
    bookInstanceIdOf,
    checkBookFile,
    deleteBooksAndShelves,
    getBookFolderFiles,
    importBookFile,
    importShelfFile,
    openBookForReading,
} = await import(
    "./BookStorage"
);

test("a book opens from its zip, which is not unzipped or copied, in a folder of its own for each opening", async () => {
    const path = "file:///documents/Books/My%20Book%20%2520.bloompub";
    withBooks({ [path]: { "meta.json": "{}", "My Book %20.htm": "", "activities/a.htm": "" } });
    copies.length = extracted.length = 0;
    const first = await openBookForReading(path);
    expect(first.htmlFile).toBe("My Book %20.htm");
    const second = await openBookForReading(path);
    expect(second.folderName).not.toBe(first.folderName);
    const inFolder = ({ folderName }: { folderName: string }) => `${path} in file:///cache/currentbook/${folderName}`;
    expect(zips.opened).toEqual(["closed", inFolder(first), "closed", inFolder(second)]);
    expect([copies, extracted]).toEqual([[], []]);
});

test("a book is checked and imported without unzipping it", async () => {
    const path = "file:///documents/Books/Owl%201.bloompub";
    const saved = withBooks({
        [path]: {
            "images/thumbnail.png": "another picture",
            "Owl.htm": '<span class="audio-sentence" id="a">Hoo</span>',
            "meta.json": JSON.stringify({ title: "Owl", bookInstanceId: "owl-1" }),
            "thumbnail.png": "picture",
            "audio/a.mp3": "sound",
        },
    });
    extracted.length = 0;

    await expect(checkBookFile(path)).resolves.toBe("owl-1");
    await expect(bookInstanceIdOf(path)).resolves.toBe("owl-1");
    const { book } = await importBookFile(path);

    expect(book.features).toContain("talkingBook");
    expect([...saved]).toEqual([[book.thumbPath, "picture"]]);
    expect(extracted).toEqual([]);
});

test.each([
    [["thumbnail.jpg"], "thumbnail.jpg"],
    [["thumbnail.jpg", "thumbnail.png"], "thumbnail.png"],
    [["thumbnail.html", "thumbnail.svg", "images/thumbnail.png"], undefined],
])("of a book's files %s, its thumbnail is %s", async (names, thumbnail) => {
    const path = "file:///documents/Books/Owl.bloompub";
    const files = Object.fromEntries(names.map((name) => [name, name]));
    const saved = withBooks({ [path]: { "Owl.htm": "", ...files } });
    const { book } = await importBookFile(path);
    expect([...saved]).toEqual(thumbnail ? [[book.thumbPath, thumbnail]] : []);
});

test("a book is refused when a file in it is damaged, or its only HTML file is in a folder", async () => {
    const damaged = "file:///cache/import/1/Damaged.bloompub";
    const noHtml = "file:///cache/import/1/NoHtml.bloompub";
    withBooks({ [damaged]: { "Owl.htm": "" }, [noHtml]: { "activities/Owl.htm": "" } }, [damaged]);
    await expect(checkBookFile(damaged)).rejects.toThrow("damaged");
    await expect(checkBookFile(noHtml)).rejects.toThrow("HTML");
});

test("a book with a damaged file is not imported, and saves no thumbnail", async () => {
    const damaged = "file:///documents/Books/Damaged.bloompub";
    const saved = withBooks({ [damaged]: { "Owl.htm": "", "thumbnail.png": "picture" } }, [damaged]);
    await expect(importBookFile(damaged)).rejects.toThrow("damaged");
    expect(saved.size).toBe(0);
});

test.each([
    ["has no allTitles", JSON.stringify({ tags: [] })],
    ["is not JSON", "{"],
    ["is missing", undefined],
])("a book whose meta.json %s is imported, named by its file", async (_, json) => {
    const path = "file:///documents/Books/No_Titles.bloompub";
    withBooks({ [path]: { "Book.htm": "", ...(json !== undefined && { "meta.json": json }) } });
    const { book } = await importBookFile(path);
    expect(book).toMatchObject({ title: "No_Titles", allTitles: {} });
});

test("deleting a book closes the book opened last, and deletes the files extracted from it", async () => {
    const path = "file:///documents/Books/Opened.bloompub";
    withBooks({ [path]: { "Book.htm": "" } });
    await openBookForReading(path);
    extracted.push(OPEN_BOOK_FOLDER);
    zips.opened.length = deleted.length = 0;

    await deleteBooksAndShelves([
        { filepath: path, title: "Opened", allTitles: {}, features: [], modifiedAt: 1 },
    ]);

    expect(zips.opened).toEqual(["closed"]);
    expect(deleted).toContain(OPEN_BOOK_FOLDER);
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

test("a book with an .html file and no .htm file is refused", async () => {
    const path = "file:///cache/import/1/Moon.bloompub";
    withBooks({ [path]: { "meta.json": JSON.stringify({ allTitles: JSON.stringify({ en: "T" }) }), "book.html": "" } });
    await expect(checkBookFile(path)).rejects.toThrow("HTML");
});

test("a book with the .htm file that opening a book looks for is accepted, even with no meta.json", async () => {
    const path = "file:///cache/import/2/Good.bloompub";
    withBooks({ [path]: { "book.htm": "" } });
    await expect(checkBookFile(path)).resolves.toBeUndefined();
});

const SD_BOOK =
    "content://com.android.externalstorage.documents/tree/1DE5-2C02%3ABloomExternal/document/1DE5-2C02%3ABloomExternal%2FBirds%2FThe%20Owl.bloompub";

test("a book on an SD card is unzipped whole to open it, from where it lies, without a copy", async () => {
    copies.length = extracted.length = unzippedAssets.length = 0;
    vi.spyOn(listings, "has").mockReturnValue(true);
    // A folder named .htm is not taken for the HTML file.
    vi.spyOn(listings, "get").mockImplementation((folder) =>
        folder.endsWith("/audio") ? ["a.mp3"] : ["folder.htm/", "meta.json", "The Owl.htm"]
    );
    const { folderName, htmlFile } = await openBookForReading(SD_BOOK);
    vi.restoreAllMocks();
    expect(htmlFile).toBe("The Owl.htm");
    expect(unzippedAssets).toEqual([SD_BOOK]);
    expect(extracted).toEqual([`${OPEN_BOOK_FOLDER}/${folderName}`]);
    expect(copies).toEqual([]);
});

test("a book on an SD card is unzipped once to import it, into a folder of the cache that is deleted afterwards", async () => {
    extracted.length = deleted.length = unzippedAssets.length = 0;
    await importBookFile(SD_BOOK);
    expect(unzippedAssets).toEqual([SD_BOOK]);
    expect(extracted).toEqual([expect.stringMatching(/^file:\/\/\/cache\/unzipped\/\d+$/)]);
    expect(deleted).toContain(extracted[0]);
});

test("a book on an SD card that fails partway through unzipping leaves none of its files in the cache", async () => {
    extracted.length = deleted.length = 0;
    brokenZips.add(SD_BOOK);
    await expect(importBookFile(SD_BOOK)).rejects.toThrow("damaged");
    brokenZips.clear();
    expect(extracted).toHaveLength(1);
    expect(deleted).toContain(extracted[0]);
});

test("the books folder's files come first, then the SD card's", async () => {
    listings.set("file:///documents/Books", ["Moon.bloompub", "notes.txt"]);
    sdFiles.push(SD_BOOK);
    await expect(getBookFolderFiles()).resolves.toEqual(["file:///documents/Books/Moon.bloompub", SD_BOOK]);
    sdFiles.length = 0;
});

test("a book's bookInstanceId is read from its meta.json, and is none when the book has none or is not a zip", async () => {
    const [owl, moon] = ["file:///documents/Books/Owl.bloompub", "file:///documents/Books/Moon.bloompub"];
    withBooks({ [owl]: { "meta.json": JSON.stringify({ bookInstanceId: "owl-1" }) }, [moon]: {} });
    await expect(bookInstanceIdOf(owl)).resolves.toBe("owl-1");
    await expect(bookInstanceIdOf(moon)).resolves.toBeUndefined();
    await expect(bookInstanceIdOf("file:///documents/Books/Broken.bloompub")).resolves.toBeUndefined();
});
