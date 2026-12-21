import { expect, test } from "vite-plus/test";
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
    store.bookOpened(moon);
    await store.store("p2.answer", "B");
    await store.store("p2.answer", "C");
    await store.store("p5.score", { possiblePoints: 1, actualPoints: 1 });

    const restarted = createPageDataStore(storage, books);
    restarted.bookOpened(moon);
    expect(await restarted.restoreMessage()).toEqual({
        messageType: "restorePageData",
        pageData: { "p2.answer": "C", "p5.score": { possiblePoints: 1, actualPoints: 1 } },
    });
});

test("a book keeps its page data when an app update moves the books folder", async () => {
    const storage = memoryStorage();
    const store = createPageDataStore(storage, books);
    store.bookOpened(moon);
    await store.store("p2.answer", "B");

    const movedBooks = "file:///app2/Documents/Books/";
    const updated = createPageDataStore(storage, movedBooks);
    updated.bookOpened(`${movedBooks}The Moon and the Cap.bloompub`);
    expect(await updated.restoreMessage()).toEqual({
        messageType: "restorePageData",
        pageData: { "p2.answer": "B" },
    });
});

test("each book keeps its own page data", async () => {
    const store = createPageDataStore(memoryStorage(), books);
    store.bookOpened(moon);
    await store.store("p2.answer", "B");

    store.bookOpened(spider);
    expect(await store.restoreMessage()).toEqual({ messageType: "restorePageData", pageData: {} });
    await store.store("p1.answer", "A");

    store.bookOpened(moon);
    expect(await store.restoreMessage()).toEqual({
        messageType: "restorePageData",
        pageData: { "p2.answer": "B" },
    });
});

test("values stored one after another without waiting are all kept", async () => {
    const storage = memoryStorage();
    const store = createPageDataStore(storage, books);
    store.bookOpened(moon);
    void store.store("p1.a", 1);
    void store.store("p1.b", 2);
    await store.store("p1.a", 3);
    expect(JSON.parse([...storage.items.values()][0])).toEqual({ "p1.a": 3, "p1.b": 2 });
});

test("a book opened again while its last value is still being saved gets that value", async () => {
    const store = createPageDataStore(memoryStorage(), books);
    store.bookOpened(moon);
    void store.store("p2.answer", "B");
    store.bookOpened(moon);
    expect(await store.restoreMessage()).toEqual({
        messageType: "restorePageData",
        pageData: { "p2.answer": "B" },
    });
});

test("before any book is opened there is nothing to restore or keep", async () => {
    const storage = memoryStorage();
    const store = createPageDataStore(storage, books);
    expect(await store.restoreMessage()).toBeUndefined();
    await store.store("p1.a", 1);
    expect(storage.items.size).toBe(0);
});

test("page data that cannot be read counts as none", async () => {
    const storage = memoryStorage();
    storage.items.set(pageDataKey(moon, books), "not JSON");
    const store = createPageDataStore(storage, books);
    store.bookOpened(moon);
    expect(await store.restoreMessage()).toEqual({ messageType: "restorePageData", pageData: {} });
});
