import { expect, test } from "vite-plus/test";
import { createBookReopener, OPEN_BOOK_KEY } from "./reopenBook";

function fakeDevice(recreated: boolean, stored: Map<string, string> = new Map()) {
    return {
        stored,
        storage: {
            getItem: async (key: string) => stored.get(key) ?? null,
            setItem: async (key: string, value: string) => void stored.set(key, value),
            removeItem: async (key: string) => void stored.delete(key),
        },
        activityRecreated: () => recreated,
    };
}

test("a recreated activity gets back the book that was open when the process ended, once", async () => {
    const before = fakeDevice(false);
    await createBookReopener(before).opened("/books/Moon.bloompub");

    const after = createBookReopener(fakeDevice(true, before.stored));
    expect(await after.take()).toBe("/books/Moon.bloompub");
    expect(before.stored.has(OPEN_BOOK_KEY)).toBe(false);
    expect(await after.take()).toBeUndefined();
});

test("a fresh start opens no book, and forgets the one that was open", async () => {
    const device = fakeDevice(false, new Map([[OPEN_BOOK_KEY, "/books/Moon.bloompub"]]));
    expect(await createBookReopener(device).take()).toBeUndefined();
    expect(device.stored.has(OPEN_BOOK_KEY)).toBe(false);
});

test("a book that was closed before the process ended is not opened again", async () => {
    const device = fakeDevice(true);
    const reopener = createBookReopener(device);
    await reopener.opened("/books/Moon.bloompub");
    await reopener.closed();
    expect(await createBookReopener(device).take()).toBeUndefined();
});

test("a second take in the same run opens nothing, though a book has opened since", async () => {
    const reopener = createBookReopener(fakeDevice(true));
    expect(await reopener.take()).toBeUndefined();
    await reopener.opened("/books/Moon.bloompub");
    expect(await reopener.take()).toBeUndefined();
});
