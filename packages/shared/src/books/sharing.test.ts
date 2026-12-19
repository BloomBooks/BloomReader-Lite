import { describe, expect, test } from "vite-plus/test";
import type { BookCollection } from "../models/BookCollection";
import type { Book, Shelf } from "../models/BookOrShelf";
import { shareSelection } from "./sharing";

function book(id: string, tags: string[] = []): Book {
    return { id, title: id, allTitles: {}, features: [], hasThumbnail: false, modifiedAt: 1, tags };
}

function shelf(id: string, tags: string[] = []): Shelf {
    return { id, label: [{ en: id }], name: id, color: "blue", tags };
}

// animals holds cats, a book on it, and the shelf birds, which holds a book of its own.
const animals = shelf("animals");
const birds = shelf("birds", ["bookshelf:animals"]);
const cats = book("cats", ["bookshelf:animals"]);
const owls = book("owls", ["bookshelf:birds"]);
const moon = book("moon");
const collection: BookCollection = { books: [cats, owls, moon], shelves: [animals, birds] };

describe("shareSelection", () => {
    test("shares one book alone as its own file", () => {
        expect(shareSelection([moon], collection)).toEqual({ kind: "book", book: moon });
    });

    test("bundles a shelf with every book and shelf on it at any depth", () => {
        expect(shareSelection([animals], collection)).toEqual({
            kind: "bundle",
            bookIds: ["cats", "owls"],
            shelfIds: ["animals", "birds"],
        });
    });

    test("bundles several items, each once, when a selected book is also on a selected shelf", () => {
        expect(shareSelection([moon, cats, animals], collection)).toEqual({
            kind: "bundle",
            bookIds: ["moon", "cats", "owls"],
            shelfIds: ["animals", "birds"],
        });
    });
});
