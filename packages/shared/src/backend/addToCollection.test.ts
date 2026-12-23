import { expect, test, vi } from "vite-plus/test";
import { createAddToCollection } from "./addToCollection";
import type { BookCollectionStore } from "./bookCollection";

const { importBookToCollection, importShelfToCollection, saveCollection } = {
    saveCollection: vi.fn(async () => {}),
    importBookToCollection: vi.fn(async (filepath: string, _save?: string) => ({
        books: [],
        shelves: [],
        newBook: { filepath, title: "The Moon" },
        meta: { title: "The Moon", allTitles: {}, bloomdVersion: 1, bookInstanceId: "moon-1" },
    })),
    importShelfToCollection: vi.fn(async (filepath: string, _save?: string) => ({
        filepath,
        id: "animals",
        label: [{ en: "Animals" }],
        color: "ffcc00",
        modifiedAt: 2,
    })),
};
const { addFile, addFileInTurn, asOneChange } = createAddToCollection(
    // The fake books have only the fields that these tests read.
    { importBookToCollection, importShelfToCollection, saveCollection } as unknown as BookCollectionStore,
    (path) => `id of ${path}`
);

test("a .bloompub is added as a book, with its meta.json", async () => {
    const added = await addFile("file:///books/The%20Moon.bloompub");
    expect(importBookToCollection).toHaveBeenCalledWith("file:///books/The%20Moon.bloompub", "now");
    expect(importShelfToCollection).not.toHaveBeenCalled();
    expect(added.item).toMatchObject({ id: "id of file:///books/The%20Moon.bloompub", title: "The Moon" });
    expect(added.meta).toMatchObject({ bookInstanceId: "moon-1" });
});

test("a .bloomshelf is added as a shelf, with no meta.json", async () => {
    importBookToCollection.mockClear();
    const added = await addFile("file:///books/animals.bloomshelf");
    expect(importShelfToCollection).toHaveBeenCalledWith("file:///books/animals.bloomshelf", "now");
    expect(importBookToCollection).not.toHaveBeenCalled();
    expect(added.item).toMatchObject({ id: "animals", name: "animals" });
    expect(added.meta).toBeUndefined();
});

test("files added within asOneChange are saved once, when the outermost ends, also when it fails", async () => {
    importBookToCollection.mockClear();
    await expect(
        asOneChange(async () => {
            await asOneChange(() => addFileInTurn("file:///books/A.bloompub"));
            await addFileInTurn("file:///books/B.bloompub");
            // A download that ends meanwhile is saved at once.
            await addFile("file:///books/C.bloompub");
            expect(saveCollection).not.toHaveBeenCalled();
            throw new Error("The device is full.");
        })
    ).rejects.toThrow("full");
    expect(saveCollection).toHaveBeenCalledOnce();
    await addFileInTurn("file:///books/D.bloompub");
    expect(importBookToCollection.mock.calls).toEqual([
        ["file:///books/A.bloompub", "later"],
        ["file:///books/B.bloompub", "later"],
        ["file:///books/C.bloompub", "now"],
        ["file:///books/D.bloompub", "now"],
    ]);
});
