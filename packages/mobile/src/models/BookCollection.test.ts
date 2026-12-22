import type { StoredBook } from "bloom-reader-shared/books/storedCollection";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

const stored = new Map<string, string>();
let setItem: (key: string, value: string) => Promise<void>;
let getItem: (key: string) => Promise<string | null>;
let getBookFolderFiles: () => Promise<string[]>;

// The books folders, as a map from each file's URL to its modification time.
const { folderFiles, deleteBooksAndShelves, importBookFile, importShelfFile, unlinked } = vi.hoisted(
    () => ({
        folderFiles: new Map<string, number>(),
        unlinked: [] as string[],
        deleteBooksAndShelves: vi.fn((_items: unknown[]) => {}),
        importBookFile: vi.fn(async (filepath: string) => {
            if (filepath.includes("bad")) throw new Error("not a zip");
            return {
                book: { filepath, title: "The Moon and the Cap" },
                meta: { title: "The Moon and the Cap", allTitles: {}, bloomdVersion: 1, bookInstanceId: "a1" },
            };
        }),
        importShelfFile: vi.fn(async (filepath: string) => ({
            filepath,
            id: "animals",
            label: [{ en: "Animals" }],
            color: "ffcc00",
            modifiedAt: 2,
        })),
    })
);

vi.mock("@react-native-async-storage/async-storage", () => ({
    default: {
        getItem: (key: string) => getItem(key),
        setItem: (key: string, value: string) => setItem(key, value),
    },
}));
vi.mock("expo-file-system", () => ({
    File: class {
        constructor(private uri: string) {}
        info() {
            const modificationTime = folderFiles.get(this.uri);
            return { exists: modificationTime !== undefined, modificationTime };
        }
    },
}));
vi.mock("../storage/BookStorage", () => ({
    deleteBooksAndShelves,
    importBookFile,
    importShelfFile,
    getBookFolderFiles: () => getBookFolderFiles(),
}));
vi.mock("../storage/sdCard", () => ({ isReadInPlace: (path: string) => path.startsWith("content://") }));
vi.mock("../util/ErrorLog", () => ({
    errorWithStack: String,
    logError: () => {},
}));
vi.mock("../util/FileUtil", () => ({
    isBookFile: (path: string) => !path.endsWith(".bloomshelf"),
    isShelfFile: (path: string) => path.endsWith(".bloomshelf"),
    safeUnlink: (path: string) => unlinked.push(path),
}));

const {
    deleteBookOrShelf,
    getCurrentCollection,
    importBookToCollection,
    importShelfToCollection,
    loadStoredCollection,
    saveCollection,
    subscribeToCollectionChanges,
    syncCollectionAndFetch,
} = await import("./BookCollection");

const sampleBook = {
    filepath: "file:///Books/The_Moon_and_the_Cap.bloompub",
    title: "The Moon and the Cap",
};

beforeEach(() => {
    stored.clear();
    folderFiles.clear();
    deleteBooksAndShelves.mockClear();
    importBookFile.mockClear();
    setItem = async (key, value) => {
        stored.set(key, value);
    };
    getItem = async (key) => stored.get(key) ?? null;
    getBookFolderFiles = async () => [...folderFiles.keys()];
});

test("finishes importing a book only once the collection with the book is stored", async () => {
    let finishWrites!: () => void;
    const writesFinish = new Promise<void>((r) => (finishWrites = r));
    // Stores the value only when the test lets the writes finish, as a slow device might.
    setItem = async (key, value) => {
        await writesFinish;
        stored.set(key, value);
    };

    let imported = false;
    const importing = importBookToCollection(sampleBook.filepath).then(
        () => (imported = true)
    );

    await new Promise((r) => setTimeout(r, 10));
    expect(imported).toBe(false);

    finishWrites();
    await importing;
    expect(JSON.parse(stored.get("bloomreader.books.books")!)).toEqual([
        sampleBook,
    ]);
});

test("returns the books it read even when saving the collection fails", async () => {
    stored.set("bloomreader.books.books", JSON.stringify([sampleBook]));
    folderFiles.set(sampleBook.filepath, 1);
    setItem = async () => {
        throw new Error("storage full");
    };

    const collection = await syncCollectionAndFetch();

    expect(collection.books).toEqual([sampleBook]);
});

test("returns the imported book even when saving the collection fails", async () => {
    setItem = async () => {
        throw new Error("storage full");
    };

    const collection = await importBookToCollection(sampleBook.filepath);

    expect(collection.newBook).toEqual(sampleBook);
    expect(collection.books).toEqual([sampleBook]);
});

test("gives the book's meta.json once the book is stored", async () => {
    const imported = await importBookToCollection(sampleBook.filepath);

    expect(imported.meta).toEqual({
        title: "The Moon and the Cap",
        allTitles: {},
        bloomdVersion: 1,
        bookInstanceId: "a1",
    });
    expect(JSON.parse(stored.get("bloomreader.books.books")!)).toEqual([sampleBook]);
});

test("importing a file that the collection holds under another spelling of its path replaces that book", async () => {
    const storedBook = { filepath: "file:///Books/The%20Moon.bloompub", title: "old" };
    stored.set("bloomreader.books.books", JSON.stringify([storedBook]));

    const collection = await importBookToCollection(
        "file:///Books/The Moon.bloompub"
    );

    expect(importBookFile).toHaveBeenCalledWith(storedBook.filepath);
    expect(collection.books.map((b) => b.filepath)).toEqual([
        storedBook.filepath,
    ]);
});

test("tells its listeners of each change to the collection, whatever made it", async () => {
    const seen: string[][] = [];
    const unsubscribe = subscribeToCollectionChanges((collection) =>
        seen.push(collection.books.map((b) => b.filepath))
    );

    await importBookToCollection(sampleBook.filepath);
    // The mocked BookStorage gives books only these two fields.
    await deleteBookOrShelf(sampleBook as StoredBook);
    unsubscribe();
    await importBookToCollection(sampleBook.filepath);

    expect(seen).toEqual([[sampleBook.filepath], []]);
});

test("tells its listeners of the imported book even when saving the collection fails", async () => {
    setItem = async () => {
        throw new Error("storage full");
    };
    const seen: string[][] = [];
    const unsubscribe = subscribeToCollectionChanges((collection) =>
        seen.push(collection.books.map((b) => b.filepath))
    );

    await importBookToCollection(sampleBook.filepath);
    unsubscribe();

    expect(seen).toEqual([[sampleBook.filepath]]);
});

test("keeps both books when two imports overlap", async () => {
    const otherBookPath = "file:///Books/Another_Book.bloompub";

    await Promise.all([
        importBookToCollection(sampleBook.filepath),
        importBookToCollection(otherBookPath),
    ]);

    const storedPaths = JSON.parse(stored.get("bloomreader.books.books")!).map(
        (b: StoredBook) => b.filepath
    );
    expect(storedPaths).toEqual([sampleBook.filepath, otherBookPath]);
});

test("goes on changing the collection after a change fails", async () => {
    getBookFolderFiles = async () => {
        throw new Error("The folder cannot be listed.");
    };
    await expect(syncCollectionAndFetch()).rejects.toThrow("listed");
    await importBookToCollection(sampleBook.filepath);

    expect(JSON.parse(stored.get("bloomreader.books.books")!)).toEqual([
        sampleBook,
    ]);
});

test("gives the collection as last changed, the same object until it changes again", async () => {
    const imported = await importBookToCollection(sampleBook.filepath);
    const current = getCurrentCollection();

    expect(current.books).toEqual(imported.books);
    expect(getCurrentCollection()).toBe(current);

    await deleteBookOrShelf(sampleBook as StoredBook);
    expect(getCurrentCollection().books).toEqual([]);
});

test.each([
    ["is not JSON", async () => "[{"],
    ["is not a list", async () => "{}"],
    ["holds something other than books and shelves", async () => "[null]"],
    ["holds an entry without its file", async () => '[{"title":"Owl"}]'],
    [
        "cannot be read back",
        async () => {
            throw new Error("Row too big to fit into CursorWindow");
        },
    ],
])("a stored list that %s is made again from the books folder, over what is in memory", async (_, read) => {
    folderFiles.set(sampleBook.filepath, 1);
    getItem = read;
    const collection = await syncCollectionAndFetch();
    expect(collection.books).toEqual([sampleBook]);
    expect(JSON.parse(stored.get("bloomreader.books.books")!)).toEqual([sampleBook]);

    // A book added while the list still cannot be read does not drop the others.
    const after = await importBookToCollection("file:///Books/Another_Book.bloompub");
    expect(after.books.map((b) => b.filepath)).toEqual([sampleBook.filepath, "file:///Books/Another_Book.bloompub"]);
});

test("the stored collection is the current one as soon as it is loaded, before the books folders are read", async () => {
    stored.set("bloomreader.books.books", JSON.stringify([sampleBook]));
    await loadStoredCollection();
    expect(getCurrentCollection()).toEqual({ books: [sampleBook], shelves: [] });
});

test("books imported to be saved later are stored and told to the listeners once, when they are saved", async () => {
    const paths = [1, 2, 3].map((n) => `file:///Books/Book${n}.bloompub`);
    const listener = vi.fn();
    const unsubscribe = subscribeToCollectionChanges(listener);
    for (const path of paths) await importBookToCollection(path, "later");
    expect(stored.size).toBe(0);
    expect(listener).not.toHaveBeenCalled();

    await saveCollection();
    await saveCollection();
    unsubscribe();

    expect(JSON.parse(stored.get("bloomreader.books.books")!).map((b: StoredBook) => b.filepath)).toEqual(paths);
    expect(listener).toHaveBeenCalledOnce();
});

describe("on start-up, the collection follows the books folder", () => {
    const storedBook = (filepath: string, modifiedAt: number) => ({
        filepath,
        title: "Stored",
        modifiedAt,
    });
    const storedPaths = () =>
        JSON.parse(stored.get("bloomreader.books.books")!).map(
            (b: StoredBook) => b.filepath
        );

    test("drops the books whose files are gone, in the app's own folder too", async () => {
        stored.set(
            "bloomreader.books.books",
            JSON.stringify([
                storedBook("file:///Books/gone.bloompub", 1),
                storedBook("file:///Books/kept.bloompub", 1),
            ])
        );
        folderFiles.set("file:///Books/kept.bloompub", 1);

        await syncCollectionAndFetch();

        expect(storedPaths()).toEqual(["file:///Books/kept.bloompub"]);
        expect(importBookFile).not.toHaveBeenCalled();
    });

    test("adds the files that the list lacks, and reads again the ones that changed", async () => {
        stored.set(
            "bloomreader.books.books",
            JSON.stringify([
                storedBook("file:///Books/same.bloompub", 1),
                storedBook("file:///Books/changed.bloompub", 1),
            ])
        );
        folderFiles.set("file:///Books/same.bloompub", 1);
        folderFiles.set("file:///Books/changed.bloompub", 2);
        folderFiles.set("file:///Books/new.bloompub", 1);

        await syncCollectionAndFetch();

        expect(importBookFile.mock.calls.map(([path]) => path)).toEqual([
            "file:///Books/changed.bloompub",
            "file:///Books/new.bloompub",
        ]);
        expect(storedPaths()).toEqual([
            "file:///Books/same.bloompub",
            "file:///Books/changed.bloompub",
            "file:///Books/new.bloompub",
        ]);
    });

    test("keeps a book whose file the folder lists with another encoding of its name", async () => {
        stored.set(
            "bloomreader.books.books",
            JSON.stringify([storedBook("file:///Books/A%20%26%20B.bloompub", 1)])
        );
        folderFiles.set("file:///Books/A%20&%20B.bloompub", 1);

        await syncCollectionAndFetch();

        expect(storedPaths()).toEqual(["file:///Books/A%20%26%20B.bloompub"]);
    });

    test("keeps the books folder's shelf, at every start, over a shelf with its id on an SD card", async () => {
        const own = { id: "animals", label: [{ en: "Wildlife" }], color: "000000", filepath: "file:///Books/Wildlife.bloomshelf", modifiedAt: 1 };
        stored.set("bloomreader.books.shelves", JSON.stringify([own]));
        folderFiles.set("file:///Books/Wildlife.bloomshelf", 1);
        folderFiles.set("content://sd/Animals.bloomshelf", 1);
        const storedShelves = () => JSON.parse(stored.get("bloomreader.books.shelves")!);

        await syncCollectionAndFetch();
        expect(storedShelves()).toEqual([own]);
        await syncCollectionAndFetch();
        expect(storedShelves()).toEqual([own]);
    });

    test("lists a shelf on an SD card once the books folder has no shelf with its id", async () => {
        folderFiles.set("content://sd/Animals.bloomshelf", 1);

        await syncCollectionAndFetch();

        expect(JSON.parse(stored.get("bloomreader.books.shelves")!).map((s: { filepath: string }) => s.filepath)).toEqual([
            "content://sd/Animals.bloomshelf",
        ]);
    });

    test("leaves out a file that cannot be read, and keeps the others", async () => {
        folderFiles.set("file:///Books/bad.bloompub", 1);
        folderFiles.set("file:///Books/good.bloompub", 1);

        await syncCollectionAndFetch();

        expect(storedPaths()).toEqual(["file:///Books/good.bloompub"]);
    });

    test("drops a listed book whose changed file cannot be read", async () => {
        stored.set(
            "bloomreader.books.books",
            JSON.stringify([
                storedBook("file:///Books/bad.bloompub", 1),
                storedBook("file:///Books/good.bloompub", 1),
            ])
        );
        folderFiles.set("file:///Books/bad.bloompub", 2);
        folderFiles.set("file:///Books/good.bloompub", 1);

        await syncCollectionAndFetch();

        expect(storedPaths()).toEqual(["file:///Books/good.bloompub"]);
    });
});

test("deleting a book deletes its files and leaves the other books in the collection", async () => {
    const otherBook = {
        filepath: "file:///Books/Another_Book.bloompub",
        title: "Another",
    };
    stored.set(
        "bloomreader.books.books",
        JSON.stringify([sampleBook, otherBook])
    );

    const remaining = await deleteBookOrShelf(sampleBook as StoredBook);

    expect(deleteBooksAndShelves).toHaveBeenCalledExactlyOnceWith([sampleBook]);
    expect(remaining.books).toEqual([otherBook]);
    expect(JSON.parse(stored.get("bloomreader.books.books")!)).toEqual([
        otherBook,
    ]);
});
test("deleting a shelf deletes its file and the files of everything on it, at any depth, and nothing else", async () => {
    const animals = { id: "animals", label: [{ en: "Animals" }], color: "ffcc00", filepath: "file:///Books/Animals.bloomshelf", modifiedAt: 1, tags: [] };
    const birds = { id: "birds", label: [{ en: "Birds" }], color: "1d4f91", filepath: "file:///Books/Birds.bloomshelf", modifiedAt: 1, tags: ["bookshelf:animals"] };
    const elephant = { filepath: "file:///Books/Elephant.bloompub", title: "Elephant", tags: ["bookshelf:animals"] };
    const owl = { filepath: "file:///Books/Owl.bloompub", title: "Owl", tags: ["bookshelf:birds"] };
    stored.set("bloomreader.books.books", JSON.stringify([sampleBook, elephant, owl]));
    stored.set("bloomreader.books.shelves", JSON.stringify([animals, birds]));

    const remaining = await deleteBookOrShelf(animals);

    expect(deleteBooksAndShelves).toHaveBeenCalledExactlyOnceWith([animals, elephant, birds, owl]);
    expect(remaining).toEqual({ books: [sampleBook], shelves: [] });
    expect(JSON.parse(stored.get("bloomreader.books.shelves")!)).toEqual([]);
});

test("a shelf that is imported, such as one downloaded, takes the place of the shelf with its id", async () => {
    const older = { id: "animals", label: [{ en: "Old" }], color: "000000", filepath: "file:///Books/Animals.bloomshelf", modifiedAt: 1 };
    stored.set("bloomreader.books.shelves", JSON.stringify([older]));

    const shelf = await importShelfToCollection("file:///Books/Animals.bloomshelf");

    expect(shelf.label).toEqual([{ en: "Animals" }]);
    expect(JSON.parse(stored.get("bloomreader.books.shelves")!)).toEqual([shelf]);
});

test("a shelf that is imported from another file deletes the file of the shelf with its id, which would otherwise come back", async () => {
    const older = { id: "animals", label: [{ en: "Old" }], color: "000000", filepath: "file:///Books/Wildlife.bloomshelf", modifiedAt: 1 };
    const other = { id: "birds", label: [{ en: "Birds" }], color: "000000", filepath: "file:///Books/Birds.bloomshelf", modifiedAt: 1 };
    stored.set("bloomreader.books.shelves", JSON.stringify([older, other]));
    unlinked.length = 0;

    const shelf = await importShelfToCollection("file:///Books/Animals.bloomshelf");

    expect(unlinked).toEqual(["file:///Books/Wildlife.bloomshelf"]);
    expect(deleteBooksAndShelves).not.toHaveBeenCalled();
    expect(JSON.parse(stored.get("bloomreader.books.shelves")!)).toEqual([other, shelf]);
});

test("a shelf that is imported leaves the file of the shelf with its id when that is on an SD card", async () => {
    const onCard = { id: "animals", label: [{ en: "Old" }], color: "000000", filepath: "content://sd/Animals.bloomshelf", modifiedAt: 1 };
    stored.set("bloomreader.books.shelves", JSON.stringify([onCard]));
    unlinked.length = 0;

    await importShelfToCollection("file:///Books/Animals.bloomshelf");

    expect(unlinked).toEqual([]);
});

test("deleting a shelf leaves the books and shelves on it that are on an SD card, and they stay in the collection", async () => {
    const animals = { id: "animals", label: [{ en: "Animals" }], color: "ffcc00", filepath: "file:///Books/Animals.bloomshelf", modifiedAt: 1, tags: [] };
    const birds = { id: "birds", label: [{ en: "Birds" }], color: "1d4f91", filepath: "content://sd/Birds.bloomshelf", modifiedAt: 1, tags: ["bookshelf:animals"] };
    const elephant = { filepath: "file:///Books/Elephant.bloompub", title: "Elephant", tags: ["bookshelf:animals"] };
    const owl = { filepath: "content://sd/Owl.bloompub", title: "Owl", tags: ["bookshelf:birds"] };
    stored.set("bloomreader.books.books", JSON.stringify([elephant, owl]));
    stored.set("bloomreader.books.shelves", JSON.stringify([animals, birds]));

    const remaining = await deleteBookOrShelf(animals);

    expect(deleteBooksAndShelves).toHaveBeenCalledExactlyOnceWith([animals, elephant]);
    expect(remaining).toEqual({ books: [owl], shelves: [birds] });
});
