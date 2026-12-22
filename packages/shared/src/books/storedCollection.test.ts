import { describe, expect, test } from "vite-plus/test";
import { bookSchema } from "../models/BookOrShelf";
import {
    StoredBook,
    StoredCollection,
    StoredShelf,
    asStoredPaths,
    collectionForFrontend,
    emptyStoredCollection,
    isUpToDate,
    itemsToDelete,
    mergeIntoCollection,
    parseShelfFile,
    withoutItems,
    withoutMissingFiles,
} from "./storedCollection";

function book(filepath: string, fields: Partial<StoredBook> = {}): StoredBook {
    return {
        filepath,
        title: filepath,
        allTitles: {},
        features: [],
        modifiedAt: 1,
        tags: [],
        ...fields,
    };
}

function shelf(id: string, fields: Partial<StoredShelf> = {}): StoredShelf {
    return {
        id,
        label: [{ en: id }],
        color: "blue",
        filepath: `file:///Books/${id}.bloomshelf`,
        modifiedAt: 1,
        tags: [],
        ...fields,
    };
}

test("a new shelf takes the place of a shelf from the same file, whatever its id", () => {
    const result = mergeIntoCollection(
        { books: [], shelves: [shelf("old", { filepath: "file:///Books/Animals.bloomshelf" }), shelf("s2")] },
        { books: [], shelves: [shelf("new", { filepath: "file:///Books/Animals.bloomshelf" })] }
    );
    expect(result.shelves.map((s) => s.id)).toEqual(["s2", "new"]);
});

describe("parseShelfFile", () => {
    test("reads a shelf file's fields", () => {
        expect(
            parseShelfFile(
                JSON.stringify({ id: "a", label: [{ en: "A" }], color: "ffcc00", tags: ["bookshelf:b"], title: "T" })
            )
        ).toEqual({ id: "a", label: [{ en: "A" }], color: "ffcc00", tags: ["bookshelf:b"], title: "T" });
    });
    test("reads tags and a title that are missing or not strings as none", () => {
        expect(
            parseShelfFile(
                JSON.stringify({ id: "a", label: [{ en: "A" }], color: "ffcc00", tags: null, title: null })
            )
        ).toEqual({ id: "a", label: [{ en: "A" }], color: "ffcc00", tags: [], title: undefined });
        expect(
            parseShelfFile(JSON.stringify({ id: "a", label: [{ en: "A" }], color: "ffcc00" }))
        ).toMatchObject({ tags: [] });
    });
    test("reads a missing colour as white and a missing label as empty, as the existing Bloom Reader does", () => {
        expect(parseShelfFile(JSON.stringify({ id: "a" }))).toMatchObject({
            id: "a",
            color: "ffffff",
            label: [],
        });
    });
    test("refuses a file without an id", () => {
        expect(() =>
            parseShelfFile(JSON.stringify({ label: [{ en: "A" }], color: "ffcc00" }))
        ).toThrow();
    });
});

const paths = (collection: StoredCollection) =>
    collection.books.map((b) => b.filepath);

test("mergeIntoCollection keeps a shelf that is not read in place over a new one with its id that is", () => {
    const own = { id: "animals", label: [{ en: "Wildlife" }], color: "000000", filepath: "file:///Books/Wildlife.bloomshelf", modifiedAt: 1 };
    const onCard = { ...own, label: [{ en: "Animals" }], filepath: "content://sd/Animals.bloomshelf" };
    const readInPlace = (path: string) => path.startsWith("content://");

    expect(mergeIntoCollection({ books: [], shelves: [own] }, { books: [], shelves: [onCard] }, readInPlace).shelves).toEqual([own]);
    expect(mergeIntoCollection({ books: [], shelves: [onCard] }, { books: [], shelves: [own] }, readInPlace).shelves).toEqual([own]);
    expect(mergeIntoCollection(emptyStoredCollection(), { books: [], shelves: [own, onCard] }, readInPlace).shelves).toEqual([own]);
    // The card's file, listed before under another id, now has the books folder's shelf's id: its old entry goes.
    const before = { ...onCard, id: "birds", label: [{ en: "Birds" }] };
    expect(mergeIntoCollection({ books: [], shelves: [own, before] }, { books: [], shelves: [onCard] }, readInPlace).shelves).toEqual([own]);
});

test("mergeIntoCollection replaces books by file and shelves by id, and adds the rest", () => {
    const collection = {
        books: [book("a"), book("b", { title: "old" })],
        shelves: [shelf("s1", { color: "old" }), shelf("s2")],
    };
    const result = mergeIntoCollection(collection, {
        books: [book("b", { title: "new" }), book("c")],
        shelves: [shelf("s1", { color: "new" })],
    });
    expect(result.books.map((b) => [b.filepath, b.title])).toEqual([
        ["a", "a"],
        ["b", "new"],
        ["c", "c"],
    ]);
    expect(result.shelves.map((s) => [s.id, s.color])).toEqual([
        ["s2", "blue"],
        ["s1", "new"],
    ]);
});

describe("deleting", () => {
    const outer = shelf("outer");
    const inner = shelf("inner", { tags: ["bookshelf:outer"] });
    const onOuter = book("on-outer", { tags: ["bookshelf:outer"] });
    const onInner = book("on-inner", { tags: ["bookshelf:inner"] });
    const loose = book("loose");
    const collection = {
        books: [onOuter, onInner, loose],
        shelves: [outer, inner],
    };

    test("a book deletes only that book", () => {
        expect(itemsToDelete(loose, collection)).toEqual([loose]);
    });

    test("a shelf deletes the shelf, what is on it and what is on the shelves inside it", () => {
        expect(itemsToDelete(outer, collection)).toEqual([
            outer,
            onOuter,
            inner,
            onInner,
        ]);
    });

    test("withoutItems leaves out books by file and shelves by id", () => {
        const result = withoutItems(collection, [inner, onInner]);
        expect(paths(result)).toEqual(["on-outer", "loose"]);
        expect(result.shelves).toEqual([outer]);
    });
});

test("withoutMissingFiles keeps only the items whose files are still there, in the app's own folder too", () => {
    const collection = {
        books: [
            book("file:///Books/gone.bloompub"),
            book("file:///Books/still-there.bloompub"),
            book("file:///Bloom/still-there.bloompub"),
            book("file:///Bloom/gone.bloompub"),
        ],
        shelves: [
            shelf("gone", { filepath: "file:///Books/gone.bloomshelf" }),
            shelf("there", { filepath: "file:///Books/there.bloomshelf" }),
        ],
    };
    const result = withoutMissingFiles(collection, [
        "file:///Books/still-there.bloompub",
        "file:///Bloom/still-there.bloompub",
        "file:///Books/there.bloomshelf",
    ]);
    expect(paths(result)).toEqual([
        "file:///Books/still-there.bloompub",
        "file:///Bloom/still-there.bloompub",
    ]);
    expect(result.shelves.map((s) => s.id)).toEqual(["there"]);
});

test("asStoredPaths spells each listed file as the collection does, whatever the encoding, and leaves new files as listed", () => {
    const collection = {
        books: [
            book("file:///Books/A%20B%20%26%20C.bloompub"),
            book("file:///Books/100%.bloompub"),
        ],
        shelves: [shelf("s", { filepath: "file:///Books/My shelf.bloomshelf" })],
    };
    expect(
        asStoredPaths(
            [
                "file:///Books/A%20B%20&%20C.bloompub",
                "file:///Books/100%25.bloompub",
                "file:///Books/My%20shelf.bloomshelf",
                "file:///Books/new%20book.bloompub",
            ],
            collection
        )
    ).toEqual([
        "file:///Books/A%20B%20%26%20C.bloompub",
        "file:///Books/100%.bloompub",
        "file:///Books/My shelf.bloomshelf",
        "file:///Books/new%20book.bloompub",
    ]);
});

describe("isUpToDate", () => {
    const existing = book("a", { modifiedAt: 5 });

    test("is true when the file was last changed when the item was read", () => {
        expect(isUpToDate(existing, 5)).toBe(true);
    });

    test.each([
        ["a new file", undefined, 5],
        ["a changed file", existing, 6],
        ["a file with no modification time", existing, undefined],
        ["a file with modification time 0", book("a", { modifiedAt: 0 }), 0],
    ])("is false for %s", (_, item, time) => {
        expect(isUpToDate(item, time)).toBe(false);
    });
});

describe("collectionForFrontend", () => {
    test("marks the books and shelves that are read in place, and no others", () => {
        const sd = "content://com.android.externalstorage.documents/tree/1DE5-2C02%3ABloomExternal/document/";
        const collection = {
            books: [book(`${sd}1DE5-2C02%3ABloomExternal%2FMoon.bloompub`), book("file:///Books/Sun.bloompub")],
            shelves: [shelf("s1", { filepath: `${sd}1DE5-2C02%3ABloomExternal%2Fs1.bloomshelf` }), shelf("s2")],
        };
        const frontend = collectionForFrontend(collection, (b) => b.filepath, (path) => path.startsWith(sd));
        expect(frontend.books.map((b) => b.readInPlace)).toEqual([true, undefined]);
        expect(frontend.shelves.map((s) => s.readInPlace)).toEqual([true, undefined]);
    });

    test("names an untitled book, and a shelf, on an SD card by its file, without the card's id and folders", () => {
        const sd = "content://com.android.externalstorage.documents/tree/1DE5-2C02%3ABloomExternal/document/";
        const { books, shelves } = collectionForFrontend(
            {
                books: [book(`${sd}1DE5-2C02%3ABloomExternal%2FMy%20books%2FThe%20Moon.bloompub`, { title: "" })],
                shelves: [shelf("s1", { filepath: `${sd}1DE5-2C02%3ABloomExternal%2FWild%20animals.bloomshelf` })],
            },
            (b) => b.filepath
        );
        expect(books[0].title).toBe("The Moon");
        expect(shelves[0].name).toBe("Wild animals");
    });

    test("keeps two books with the same title, or with the same file name in different folders, in the order of their paths", () => {
        const collection = {
            books: [
                book("file:///Books/Moon.bloompub", { title: "Moon" }),
                book("file:///Books/Moon 2.bloompub", { title: "Moon" }),
                book("file:///Bloom/Moon.bloompub", { title: "Moon" }),
            ],
            shelves: [],
        };
        expect(
            collectionForFrontend(collection, (b) => b.filepath).books.map(
                (b) => b.id
            )
        ).toEqual([
            "file:///Bloom/Moon.bloompub",
            "file:///Books/Moon 2.bloompub",
            "file:///Books/Moon.bloompub",
        ]);
    });

    test("gives the books, and the shelves, in the order of their paths, as the existing Bloom Reader orders items of the same name, numbers by their value", () => {
        const collection = {
            books: [
                book("file:///Books/Moon 10.bloompub", { title: "Moon" }),
                book("file:///Books/Moon 9.bloompub", { title: "Moon" }),
                book("file:///Books/moon 1.bloompub", { title: "Moon" }),
            ],
            shelves: [shelf("b", { filepath: "file:///Books/b.bloomshelf" }), shelf("a", { filepath: "file:///Books/a.bloomshelf" })],
        };
        const frontend = collectionForFrontend(collection, (b) => b.filepath);
        expect(frontend.books.map((b) => b.id)).toEqual([
            "file:///Books/moon 1.bloompub",
            "file:///Books/Moon 9.bloompub",
            "file:///Books/Moon 10.bloompub",
        ]);
        expect(frontend.shelves.map((s) => s.id)).toEqual(["a", "b"]);
    });

    test("names a book stored with an empty title by its file", () => {
        const collection = {
            books: [book("file:///Books/The%20Moon.bloompub", { title: "" })],
            shelves: [],
        };
        expect(
            collectionForFrontend(collection, (b) => b.filepath).books[0].title
        ).toBe("The Moon");
    });

    test("gives no paths, names each book by its id, and says whether it has a thumbnail", () => {
        const collection = {
            books: [
                book("file:///Books/a.bloompub", {
                    title: "A",
                    allTitles: { en: "A" },
                    features: ["talkingBook"],
                    thumbPath: "file:///thumbs/a.jpg",
                    tags: ["topic:Story Book"],
                    brandingProjectName: "Default",
                    bloomdVersion: 1,
                }),
                book("file:///Books/b.bloompub", { tags: undefined }),
            ],
            shelves: [shelf("s", { tags: undefined })],
        };
        const result = collectionForFrontend(
            collection,
            (b) => `id of ${b.filepath}`
        );
        expect(result).toEqual({
            books: [
                {
                    id: "id of file:///Books/a.bloompub",
                    title: "A",
                    allTitles: { en: "A" },
                    features: ["talkingBook"],
                    hasThumbnail: true,
                    modifiedAt: 1,
                    tags: ["topic:Story Book"],
                },
                {
                    id: "id of file:///Books/b.bloompub",
                    title: "file:///Books/b.bloompub",
                    allTitles: {},
                    features: [],
                    hasThumbnail: false,
                    modifiedAt: 1,
                    tags: [],
                },
            ],
            shelves: [
                { id: "s", label: [{ en: "s" }], name: "s", color: "blue", tags: [] },
            ],
        });
    });

    test("names each shelf by its file, without the folder, the extension or percent-escapes", () => {
        const collection = {
            books: [],
            shelves: [shelf("s", { filepath: "file:///Books/My%20Animals.bloomshelf" })],
        };
        expect(collectionForFrontend(collection, (b) => b.filepath).shelves[0].name).toBe(
            "My Animals"
        );
    });

    test("gives a shelf the title in its file, and none when its file has none", () => {
        const collection = {
            books: [],
            shelves: [shelf("a", { title: "Animals" }), shelf("b")],
        };
        const shelves = collectionForFrontend(collection, (b) => b.filepath).shelves;
        expect(shelves[0].title).toBe("Animals");
        expect(shelves[1].title).toBeUndefined();
    });

    test("reads tags that are not a list of strings as no tags, and still gives the rest of the collection", () => {
        const collection = {
            books: [
                book("file:///Books/bad.bloompub", {
                    tags: "bookshelf:a" as unknown as string[],
                }),
                book("file:///Books/mixed.bloompub", {
                    tags: [42, "topic:Story Book"] as unknown as string[],
                }),
                book("file:///Books/good.bloompub", { tags: ["bookshelf:a"] }),
            ],
            shelves: [shelf("a", { tags: {} as unknown as string[] })],
        };
        const result = collectionForFrontend(collection, (b) => b.filepath);
        // In the order of their paths: bad, good, mixed.
        expect(result.books.map((b) => b.tags)).toEqual([
            [],
            ["bookshelf:a"],
            ["topic:Story Book"],
        ]);
        expect(result.shelves[0].tags).toEqual([]);
    });

    test("leaves out a book's titles and features that are not strings, and names a book with a title that is not a string by its file, so every book fits bookSchema", () => {
        const odd = (fields: Record<string, unknown>) => fields as Partial<StoredBook>;
        const collection = {
            books: [
                book("file:///Books/Null%20Titles.bloompub", odd({ allTitles: null, title: 5 })),
                book("file:///Books/list.bloompub", odd({ allTitles: ["Moon"], features: "quiz" })),
                book("file:///Books/mixed.bloompub", odd({ allTitles: { en: "Moon", fr: 5 }, features: ["quiz", 1] })),
            ],
            shelves: [],
        };
        const books = collectionForFrontend(collection, (b) => b.filepath).books;
        // In the order of their paths, which compare without regard to case.
        expect(books.map((b) => [b.title, b.allTitles, b.features])).toEqual([
            ["file:///Books/list.bloompub", {}, []],
            ["file:///Books/mixed.bloompub", { en: "Moon" }, ["quiz"]],
            ["Null Titles", {}, []],
        ]);
        for (const b of books) expect(bookSchema.safeParse(b).success).toBe(true);
    });
});
