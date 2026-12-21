import { expect, test, vi } from "vite-plus/test";
import { createPageDataStore, KeyValueStorage, pageDataKey } from "./pageData";

function memoryStorage(): KeyValueStorage & { items: Map<string, string> } {
    const items = new Map<string, string>();
    return {
        items,
        getItem: async (key) => items.get(key) ?? null,
        setItem: async (key, value) => {
            items.set(key, value);
        },
    };
}

const books = "file:///app/Documents/Books";
const moon = `${books}/The Moon and the Cap.bloompub`;
const spider = `${books}/Spider.bloompub`;

test("a book that is opened again gets back what its pages stored, also after the app restarts", async () => {
    const storage = memoryStorage();
    const store = createPageDataStore(storage, books);
    await store.store(moon, "p2.answer", "B");
    await store.store(moon, "p2.answer", "C");
    await store.store(moon, "p5.score", { possiblePoints: 1, actualPoints: 1 });

    const restarted = createPageDataStore(storage, books);
    expect(await restarted.get(moon)).toEqual({
        "p2.answer": "C",
        "p5.score": { possiblePoints: 1, actualPoints: 1 },
    });
});

test("a book keeps its page data when an app update moves the books folder", async () => {
    const storage = memoryStorage();
    const store = createPageDataStore(storage, books);
    await store.store(moon, "p2.answer", "B");

    const movedBooks = "file:///app2/Documents/Books/";
    const updated = createPageDataStore(storage, movedBooks);
    expect(await updated.get(`${movedBooks}The Moon and the Cap.bloompub`)).toEqual({ "p2.answer": "B" });
});

test("each book keeps its own page data", async () => {
    const store = createPageDataStore(memoryStorage(), books);
    await store.store(moon, "p2.answer", "B");
    expect(await store.get(spider)).toEqual({});
    await store.store(spider, "p1.answer", "A");
    expect(await store.get(moon)).toEqual({ "p2.answer": "B" });
});

test("values stored one after another without waiting are all kept", async () => {
    const storage = memoryStorage();
    const store = createPageDataStore(storage, books);
    void store.store(moon, "p1.a", 1);
    void store.store(moon, "p1.b", 2);
    await store.store(moon, "p1.a", 3);
    expect(JSON.parse([...storage.items.values()][0])).toEqual({ "p1.a": 3, "p1.b": 2 });
});

test("a book opened again while its last value is still being saved gets that value", async () => {
    const store = createPageDataStore(memoryStorage(), books);
    void store.store(moon, "p2.answer", "B");
    expect(await store.get(moon)).toEqual({ "p2.answer": "B" });
});

test("page data that cannot be read counts as none", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const storage = memoryStorage();
    storage.items.set(pageDataKey(moon, books), "not JSON");
    const store = createPageDataStore(storage, books);
    expect(await store.get(moon)).toEqual({});
    warn.mockRestore();
});

test("a value stored while the book's page data cannot be read does not replace the values it already has", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const storage = memoryStorage();
    const store = createPageDataStore(storage, books);
    await store.store(moon, "p2.answer", "B");
    const getItem = storage.getItem;
    storage.getItem = () => Promise.reject(new Error("storage busy"));
    await store.store(moon, "p3.answer", "C");
    expect(await store.get(moon)).toEqual({});
    storage.getItem = getItem;
    expect(await store.get(moon)).toEqual({ "p2.answer": "B" });
    warn.mockRestore();
});
