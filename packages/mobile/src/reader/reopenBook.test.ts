import { expect, test, vi } from "vite-plus/test";
import { createBookReopener, OPEN_BOOK_KEY } from "./reopenBook";

const MOON = { path: "/books/Moon.bloompub", shelfIds: ["animals", "cats"] };

function fakeDevice(recreated: boolean, stored: Map<string, string> = new Map(), files = [MOON.path]) {
    return {
        stored,
        storage: {
            getItem: async (key: string) => stored.get(key) ?? null,
            setItem: async (key: string, value: string) => void stored.set(key, value),
            removeItem: async (key: string) => void stored.delete(key),
        },
        activityRecreated: () => recreated,
        exists: (path: string) => files.includes(path),
    };
}

test("a recreated activity gets back the book that was open when the process ended, with its shelves, once", async () => {
    const before = fakeDevice(false);
    await createBookReopener(before).opened(MOON);

    const after = createBookReopener(fakeDevice(true, before.stored));
    expect(await after.take()).toEqual(MOON);
    expect(before.stored.has(OPEN_BOOK_KEY)).toBe(false);
    expect(await after.take()).toBeUndefined();
});

test("a fresh start opens no book, and forgets the one that was open", async () => {
    const before = fakeDevice(false);
    await createBookReopener(before).opened(MOON);
    expect(await createBookReopener(before).take()).toBeUndefined();
    expect(before.stored.has(OPEN_BOOK_KEY)).toBe(false);
});

test("a book whose file is gone is not opened again", async () => {
    const before = fakeDevice(false);
    await createBookReopener(before).opened(MOON);
    expect(await createBookReopener(fakeDevice(true, before.stored, [])).take()).toBeUndefined();
});

test("a book that was closed before the process ended is not opened again", async () => {
    const device = fakeDevice(true);
    const reopener = createBookReopener(device);
    await reopener.opened(MOON);
    await reopener.closed();
    expect(await createBookReopener(device).take()).toBeUndefined();
});

test("a book that the user opens before the page asks takes the place of the one that was open, and is kept", async () => {
    const before = fakeDevice(false);
    await createBookReopener(before).opened(MOON);
    const device = fakeDevice(true, before.stored);
    const reopener = createBookReopener(device);
    await reopener.opened({ path: "/books/Sun.bloompub", shelfIds: [] });
    expect(await reopener.take()).toBeUndefined();
    expect(device.stored.get(OPEN_BOOK_KEY)).toContain("Sun");
});

test("a book that closes before the page asks, as when another app sends a file, is not opened again", async () => {
    const before = fakeDevice(false);
    await createBookReopener(before).opened(MOON);
    const reopener = createBookReopener(fakeDevice(true, before.stored));
    const closed = reopener.closed();
    expect(await reopener.take()).toBeUndefined();
    await closed;
});

test("a second take in the same run opens nothing, though a book has opened since", async () => {
    const reopener = createBookReopener(fakeDevice(true));
    expect(await reopener.take()).toBeUndefined();
    await reopener.opened(MOON);
    expect(await reopener.take()).toBeUndefined();
});

test("after the system ends the page process, the new page gets the book that was open, once, also on a fresh start", async () => {
    const reopener = createBookReopener(fakeDevice(false));
    expect(await reopener.take()).toBeUndefined();
    await reopener.opened(MOON);
    await reopener.pageEnded(false);
    expect(await reopener.take()).toEqual(MOON);
    expect(await reopener.take()).toBeUndefined();
});

test("a book reopened after the page ended is not reopened when the new page ends too, as on iOS, which never says that a page crashed", async () => {
    const device = fakeDevice(false);
    const reopener = createBookReopener(device);
    await reopener.opened(MOON);
    await reopener.pageEnded(false);
    await reopener.opened((await reopener.take())!);
    await reopener.pageEnded(false);
    expect(await reopener.take()).toBeUndefined();
    expect(device.stored.has(OPEN_BOOK_KEY)).toBe(false);
    // Opened again by the reader, the book is reopened after its page ends, as before.
    await reopener.opened(MOON);
    await reopener.pageEnded(false);
    expect(await reopener.take()).toEqual(MOON);
});

test("after the page crashes, the new page opens no book, and a later start does not either", async () => {
    const device = fakeDevice(true);
    const reopener = createBookReopener(device);
    await reopener.take();
    await reopener.opened(MOON);
    await reopener.pageEnded(true);
    expect(await reopener.take()).toBeUndefined();
    expect(await createBookReopener(device).take()).toBeUndefined();
});

test("after the page process ends with no book open, the new page opens none", async () => {
    const reopener = createBookReopener(fakeDevice(false));
    await reopener.take();
    await reopener.pageEnded(false);
    expect(await reopener.take()).toBeUndefined();
});

test("a page that ends on a fresh start, before it asked, does not open the book of an earlier run", async () => {
    const before = fakeDevice(false);
    await createBookReopener(before).opened(MOON);
    const reopener = createBookReopener(before);
    await reopener.pageEnded(false);
    expect(await reopener.take()).toBeUndefined();
});

test("a stored book that is damaged opens nothing, and is forgotten", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const stored = new Map([[OPEN_BOOK_KEY, '{"path":"file:///Bo']]);
    expect(await createBookReopener(fakeDevice(true, stored)).take()).toBeUndefined();
    expect(stored.size).toBe(0);
});
