import { expect, test, vi } from "vite-plus/test";

const stored = new Map<string, string>();
let finishWrites!: () => void;
const writesFinish = new Promise<void>((resolve) => (finishWrites = resolve));

vi.mock("@react-native-async-storage/async-storage", () => ({
    default: {
        getItem: async (key: string) => stored.get(key) ?? null,
        // Stores the value only when the test lets the writes finish, as a slow device might.
        setItem: async (key: string, value: string) => {
            await writesFinish;
            stored.set(key, value);
        },
    },
}));
vi.mock("expo-file-system", () => ({ File: class {} }));
vi.mock("../storage/BookStorage", () => ({
    importBookFile: async (filepath: string) => ({
        filepath,
        title: "The Moon and the Cap",
    }),
}));
vi.mock("../util/BRAnalytics", () => ({ addedBooks: () => {} }));
vi.mock("../util/FileUtil", () => ({
    isBookFile: () => true,
    isShelfFile: () => false,
}));

const { importBookToCollection } = await import("./BookCollection");

test("finishes importing a book only once the collection with the book is stored", async () => {
    let imported = false;
    const importing = importBookToCollection(
        "file:///Books/The_Moon_and_the_Cap.bloompub",
        null
    ).then(() => (imported = true));

    await new Promise((r) => setTimeout(r, 10));
    expect(imported).toBe(false);

    finishWrites();
    await importing;
    expect(JSON.parse(stored.get("bloomreader.books.books")!)).toEqual([
        {
            filepath: "file:///Books/The_Moon_and_the_Cap.bloompub",
            title: "The Moon and the Cap",
        },
    ]);
});
