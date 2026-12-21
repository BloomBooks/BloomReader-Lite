import { describe, expect, test } from "vite-plus/test";
import type { BookCollection } from "./BookCollection";
import {
    Book,
    Shelf,
    collectionForShelf,
    displayName,
    isShelf,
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
    return { id, label: [{ en: id }], color: "blue", tags: [], ...fields };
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

    test("of a shelf is its label in the user's language, or its first label", () => {
        expect(
            displayName(shelf("s", { label: [{ fr: "Étagère" }, { en: "Shelf" }] }))
        ).toBe("Shelf");
        expect(displayName(shelf("s", { label: [{ fr: "Étagère" }] }))).toBe(
            "Étagère"
        );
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
