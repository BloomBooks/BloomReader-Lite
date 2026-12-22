import { describe, expect, test, vi } from "vite-plus/test";
import type { BookCollection } from "./BookCollection";
import {
    Book,
    Shelf,
    collectionForShelf,
    displayName,
    isShelf,
    recursiveListForShelf,
    shelfName,
    sortedListForShelf,
} from "./BookOrShelf";

function book(id: string, fields: Partial<Book> = {}): Book {
    return {
        id,
        title: id,
        allTitles: {},
        features: [],
        hasThumbnail: false,
        modifiedAt: 1,
        tags: [],
        ...fields,
    };
}

function shelf(id: string, fields: Partial<Shelf> = {}): Shelf {
    return { id, label: [{ en: id }], name: id, color: "blue", tags: [], ...fields };
}

test("isShelf tells a shelf from a book, though both have an id", () => {
    expect(isShelf(shelf("s"))).toBe(true);
    expect(isShelf(book("b"))).toBe(false);
});

describe("displayName", () => {
    test("of a book is its title, whatever titles allTitles holds", () => {
        expect(
            displayName(book("b", { title: "Title", allTitles: { en: "English" } }))
        ).toBe("Title");
    });

    test("of a shelf is its label in the user's language, or its English label, or the name of its file", () => {
        expect(
            displayName(shelf("s", { label: [{ fr: "Étagère" }, { en: "Shelf" }] }))
        ).toBe("Shelf");
        expect(
            displayName(shelf("s", { label: [{ fr: "Étagère" }], name: "My shelf" }))
        ).toBe("My shelf");
    });

    test("of a shelf whose file has a title is that title, unless it is empty", () => {
        expect(displayName(shelf("s", { label: [{ en: "Label" }], title: "Title" }))).toBe("Title");
        expect(displayName(shelf("s", { label: [{ en: "Label" }], title: "" }))).toBe("Label");
    });
});

describe("shelfName", () => {
    const labels: Record<string, string>[] = [{ en: "Animals" }, { fr: "Animaux" }, { fr: "Bêtes" }];

    test("is the first label in the UI language, compared by its language subtag", () => {
        expect(shelfName(shelf("s", { label: labels }), "fr")).toBe("Animaux");
        expect(shelfName(shelf("s", { label: labels }), "fr-CA")).toBe("Animaux");
    });

    test("is the last English label when none is in the UI language", () => {
        expect(
            shelfName(shelf("s", { label: [{ en: "One" }, { en: "Two" }] }), "es")
        ).toBe("Two");
    });

    test("is the name of the shelf's file when no label is in the UI language or English", () => {
        expect(
            shelfName(shelf("s", { label: [{ fr: "Animaux" }], name: "Animals" }), "es")
        ).toBe("Animals");
    });
});

describe("collectionForShelf", () => {
    const outer = shelf("outer");
    const inner = shelf("inner", { tags: ["bookshelf:outer"] });
    const collection: BookCollection = {
        books: [
            book("on-outer", { tags: ["bookshelf:outer"] }),
            book("on-inner", { tags: ["bookshelf:inner"] }),
            book("on-a-missing-shelf", { tags: ["bookshelf:missing"] }),
            book("loose"),
        ],
        shelves: [outer, inner],
    };
    const ids = (c: BookCollection) => [
        ...c.shelves.map((s) => s.id),
        ...c.books.map((b) => b.id),
    ];

    test("at the top level holds the items on no shelf, or on a shelf that the collection does not have", () => {
        expect(ids(collectionForShelf(undefined, collection))).toEqual([
            "outer",
            "on-a-missing-shelf",
            "loose",
        ]);
    });

    test("for a shelf holds only what is directly on it", () => {
        expect(ids(collectionForShelf(outer, collection))).toEqual([
            "inner",
            "on-outer",
        ]);
    });

    test("puts an item tagged for two shelves on both, and not at the top level", () => {
        const both = book("both", { tags: ["bookshelf:missing", "bookshelf:inner", "bookshelf:outer"] });
        const withBoth = { ...collection, books: [both] };
        expect(ids(collectionForShelf(outer, withBoth))).toEqual(["inner", "both"]);
        expect(ids(collectionForShelf(inner, withBoth))).toEqual(["both"]);
        expect(ids(collectionForShelf(undefined, withBoth))).toEqual(["outer"]);
    });

    test("reads the shelf id in a tag without the spaces around it", () => {
        const spaced = book("spaced", { tags: ["bookshelf: inner "] });
        expect(ids(collectionForShelf(inner, { ...collection, books: [spaced] }))).toEqual([
            "spaced",
        ]);
    });
});

describe("recursiveListForShelf", () => {
    test("lists the shelf, what is on it, and what is on the shelves inside it at any depth", () => {
        const top = shelf("top");
        const middle = shelf("middle", { tags: ["bookshelf:top"] });
        const bottom = shelf("bottom", { tags: ["bookshelf:middle"] });
        const collection: BookCollection = {
            books: [
                book("on-top", { tags: ["bookshelf:top"] }),
                book("on-bottom", { tags: ["bookshelf:bottom"] }),
                book("elsewhere"),
            ],
            shelves: [top, middle, bottom],
        };
        expect(recursiveListForShelf(top, collection).map((i) => i.id)).toEqual([
            "top",
            "on-top",
            "middle",
            "bottom",
            "on-bottom",
        ]);
    });

    test("lists each item once when shelves are tagged into each other or an item is on two of them", () => {
        const a = shelf("a", { tags: ["bookshelf:b"] });
        const b = shelf("b", { tags: ["bookshelf:a"] });
        const collection: BookCollection = {
            books: [book("on-both", { tags: ["bookshelf:a", "bookshelf:b"] })],
            shelves: [a, b],
        };
        expect(recursiveListForShelf(a, collection).map((i) => i.id)).toEqual([
            "a",
            "on-both",
            "b",
        ]);
    });
});

test("sortedListForShelf sorts shelves and books together by the name the user sees", () => {
    const collection: BookCollection = {
        books: [
            book("b1", { title: "Cat" }),
            book("b2", { title: "Apple" }),
        ],
        shelves: [shelf("s", { label: [{ en: "Bird" }] })],
    };
    expect(sortedListForShelf(undefined, collection).map((i) => i.id)).toEqual([
        "b2",
        "s",
        "b1",
    ]);
});

test("sortedListForShelf lists what is on a shelf, sorted with shelves inside it by the name in the UI language", () => {
    const outer = shelf("outer");
    const collection: BookCollection = {
        books: [
            book("cat", { title: "Cat", tags: ["bookshelf:outer"] }),
            book("ant", { title: "Ant", tags: ["bookshelf:outer"] }),
            book("loose", { title: "Loose" }),
        ],
        shelves: [
            outer,
            shelf("birds", {
                label: [{ en: "Birds" }, { fr: "Oiseaux" }],
                tags: ["bookshelf:outer"],
            }),
        ],
    };
    expect(sortedListForShelf(outer, collection, "en").map((i) => i.id)).toEqual([
        "ant",
        "birds",
        "cat",
    ]);
    expect(sortedListForShelf(outer, collection, "fr").map((i) => i.id)).toEqual([
        "ant",
        "cat",
        "birds",
    ]);
});

test("sortedListForShelf puts Book 2 before Book 10, and keeps the given order of books with the same title", () => {
    const collection: BookCollection = {
        books: [
            book("first", { title: "Book 10" }),
            book("second", { title: "book 2" }),
            book("third", { title: "Book 10" }),
        ],
        shelves: [],
    };
    expect(sortedListForShelf(undefined, collection).map((i) => i.id)).toEqual([
        "second",
        "first",
        "third",
    ]);
});

test("sortedListForShelf keeps the given order of books with the same title where the sort is not stable, as in Chrome before 70", () => {
    // A sort that puts items that compare equal in the reverse of their order.
    const stableSort = Array.prototype.sort;
    const sort = vi.spyOn(Array.prototype, "sort").mockImplementation(function <T>(this: T[], compare?: (a: T, b: T) => number) {
        return stableSort.call(this.reverse(), compare) as T[];
    });
    try {
        const collection: BookCollection = {
            books: [book("first", { title: "Moon" }), book("second", { title: "Moon" }), book("third", { title: "Moon" })],
            shelves: [],
        };
        expect(sortedListForShelf(undefined, collection).map((i) => i.id)).toEqual(["first", "second", "third"]);
    } finally {
        sort.mockRestore();
    }
});
