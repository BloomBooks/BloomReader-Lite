import { expect, test, vi } from "vite-plus/test";

const { importBookToCollection, importShelfToCollection } = vi.hoisted(() => ({
    importBookToCollection: vi.fn(async (filepath: string) => ({
        books: [],
        shelves: [],
        newBook: { filepath, title: "The Moon" },
        meta: { title: "The Moon", allTitles: {}, bloomdVersion: 1, bookInstanceId: "moon-1" },
    })),
    importShelfToCollection: vi.fn(async (filepath: string) => ({
        filepath,
        id: "animals",
        label: [{ en: "Animals" }],
        color: "ffcc00",
        modifiedAt: 2,
    })),
}));
vi.mock("../models/BookCollection", () => ({ importBookToCollection, importShelfToCollection }));
vi.mock("../api/bookIds", () => ({ bookIdFor: (path: string) => `id of ${path}` }));

import { addFile } from "./addToCollection";

test("a .bloompub is added as a book, with its meta.json", async () => {
    const added = await addFile("file:///books/The%20Moon.bloompub");
    expect(importBookToCollection).toHaveBeenCalledWith("file:///books/The%20Moon.bloompub");
    expect(importShelfToCollection).not.toHaveBeenCalled();
    expect(added.item).toMatchObject({ id: "id of file:///books/The%20Moon.bloompub", title: "The Moon" });
    expect(added.meta).toMatchObject({ bookInstanceId: "moon-1" });
});

test("a .bloomshelf is added as a shelf, with no meta.json", async () => {
    importBookToCollection.mockClear();
    const added = await addFile("file:///books/animals.bloomshelf");
    expect(importShelfToCollection).toHaveBeenCalledWith("file:///books/animals.bloomshelf");
    expect(importBookToCollection).not.toHaveBeenCalled();
    expect(added.item).toMatchObject({ id: "animals", name: "animals" });
    expect(added.meta).toBeUndefined();
});
