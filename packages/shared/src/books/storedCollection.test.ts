import { describe, expect, test } from "vite-plus/test";
import {
    StoredBook,
    StoredCollection,
    StoredShelf,
    collectionForFrontend,
    isUpToDate,
    itemsToDelete,
    mergeIntoCollection,
    removeDuplicateBooks,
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

const paths = (collection: StoredCollection) =>
    collection.books.map((b) => b.filepath);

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

test("withoutMissingFiles keeps the items in the app's own folders and those whose files are still there", () => {
    const collection = {
        books: [
            book("file:///Books/mine.bloompub"),
            book("file:///Bloom/still-there.bloompub"),
            book("file:///Bloom/gone.bloompub"),
        ],
        shelves: [
            shelf("gone", { filepath: "file:///Bloom/gone.bloomshelf" }),
            shelf("mine", { filepath: "file:///Books/mine.bloomshelf" }),
        ],
    };
    const result = withoutMissingFiles(
        collection,
        ["file:///Bloom/still-there.bloompub"],
        ["file:///Books"]
    );
    expect(paths(result)).toEqual([
        "file:///Books/mine.bloompub",
        "file:///Bloom/still-there.bloompub",
    ]);
    expect(result.shelves.map((s) => s.id)).toEqual(["mine"]);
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

describe("removeDuplicateBooks", () => {
    test("keeps the newer of two books whose files have the same name, in the place of the first", () => {
        const books = [
            book("file:///Books/Moon.bloompub", { modifiedAt: 1 }),
            book("file:///Books/Sun.bloompub"),
            book("file:///Bloom/Moon.bloompub", { modifiedAt: 2 }),
        ];
        expect(removeDuplicateBooks(books, []).map((b) => b.filepath)).toEqual([
            "file:///Bloom/Moon.bloompub",
            "file:///Books/Sun.bloompub",
        ]);
    });

    test("keeps the first of two books of the same age", () => {
        const books = [
            book("file:///Books/Moon.bloompub", { title: "first" }),
            book("file:///Bloom/Moon.bloompub", { title: "second" }),
        ];
        expect(removeDuplicateBooks(books, []).map((b) => b.title)).toEqual([
            "first",
        ]);
    });

    test("keeps both of two books with the same file name on different shelves", () => {
        const books = [
            book("file:///Books/Moon.bloompub", { tags: ["bookshelf:a"] }),
            book("file:///Bloom/Moon.bloompub", { tags: ["bookshelf:b"] }),
        ];
        expect(
            removeDuplicateBooks(books, [shelf("a"), shelf("b")])
        ).toHaveLength(2);
    });

    test("treats a book on a shelf that the collection lacks as one at the top level", () => {
        const books = [
            book("file:///Books/Moon.bloompub", { modifiedAt: 1 }),
            book("file:///Bloom/Moon.bloompub", {
                modifiedAt: 2,
                tags: ["bookshelf:missing"],
            }),
        ];
        expect(removeDuplicateBooks(books, []).map((b) => b.filepath)).toEqual([
            "file:///Bloom/Moon.bloompub",
        ]);
    });
});

describe("collectionForFrontend", () => {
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
                { id: "s", label: [{ en: "s" }], color: "blue", tags: [] },
            ],
        });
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
        expect(result.books.map((b) => b.tags)).toEqual([
            [],
            ["topic:Story Book"],
            ["bookshelf:a"],
        ]);
        expect(result.shelves[0].tags).toEqual([]);
    });

    test("leaves out duplicate books", () => {
        const collection = {
            books: [
                book("file:///Books/Moon.bloompub", { modifiedAt: 1 }),
                book("file:///Bloom/Moon.bloompub", { modifiedAt: 2 }),
            ],
            shelves: [],
        };
        expect(
            collectionForFrontend(collection, (b) => b.filepath).books.map(
                (b) => b.id
            )
        ).toEqual(["file:///Bloom/Moon.bloompub"]);
    });
});
