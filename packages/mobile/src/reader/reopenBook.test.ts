import { describe, expect, test, vi } from "vite-plus/test";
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

describe("while the page's question is being answered", () => {
    const SUN = { path: "/books/Sun.bloompub", shelfIds: [] };
    async function recreated() {
        const before = fakeDevice(false);
        await createBookReopener(before).opened(MOON);
        const device = fakeDevice(true, before.stored);
        return { device, reopener: createBookReopener(device) };
    }

    test("a book that the user opens takes the place of the one that was open, and is kept", async () => {
        const { device, reopener } = await recreated();
        const taken = reopener.take();
        await reopener.opened(SUN);
        expect(await taken).toBeUndefined();
        expect(JSON.parse(device.stored.get(OPEN_BOOK_KEY)!)).toEqual(SUN);
    });

    test("a file that another app sends, which closes the book, keeps it from opening again", async () => {
        const { reopener } = await recreated();
        const taken = reopener.take();
        await reopener.closed();
        expect(await taken).toBeUndefined();
    });
});

test("a file that another app sends before the page asks keeps the book from opening again", async () => {
    const before = fakeDevice(false);
    await createBookReopener(before).opened(MOON);
    const afterStart = createBookReopener(fakeDevice(true, before.stored));
    void afterStart.closed();
    expect(await afterStart.take()).toBeUndefined();

    const afterPageEnd = createBookReopener(fakeDevice(false, new Map([])));
    await afterPageEnd.opened(MOON);
    await afterPageEnd.pageEnded(false);
    void afterPageEnd.closed();
    expect(await afterPageEnd.take()).toBeUndefined();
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
