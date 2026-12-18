import { beforeEach, expect, test, vi } from "vite-plus/test";

const stored = new Map<string, string>();
let setItem: (key: string, value: string) => Promise<void>;

vi.mock("@react-native-async-storage/async-storage", () => ({
    default: {
        getItem: async (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => setItem(key, value),
    },
}));
vi.mock("expo-file-system", () => ({ File: class {} }));
vi.mock("../storage/BookStorage", () => ({
    importBookFile: async (filepath: string) => ({
        filepath,
        title: "The Moon and the Cap",
    }),
    getPublicDirFiles: async () => [],
    privateStorageDirs: () => ["file:///Books"],
}));
vi.mock("../util/BRAnalytics", () => ({ addedBooks: () => {} }));
vi.mock("../util/ErrorLog", () => ({
    castUnknownErrorToString: String,
    logError: () => {},
}));
vi.mock("../util/FileUtil", () => ({
    isBookFile: () => true,
    isShelfFile: () => false,
}));

const { importBookToCollection, syncCollectionAndFetch } = await import(
    "./BookCollection"
);

const sampleBook = {
    filepath: "file:///Books/The_Moon_and_the_Cap.bloompub",
    title: "The Moon and the Cap",
};

beforeEach(() => {
    stored.clear();
    setItem = async (key, value) => {
        stored.set(key, value);
    };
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
    const importing = importBookToCollection(sampleBook.filepath, null).then(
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

    const collection = await importBookToCollection(sampleBook.filepath, null);

    expect(collection.newBook).toEqual(sampleBook);
    expect(collection.books).toEqual([sampleBook]);
});
