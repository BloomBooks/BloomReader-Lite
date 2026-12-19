import { describe, expect, test } from "vite-plus/test";
import { booksToImport, FoundFile, importedKey, offerOldBloomFolder } from "./lostBooks";

const file = (name: string, modified = 100, folder = "Bloom"): FoundFile => ({
    uri: `content://docs/${folder}/${encodeURIComponent(name)}`,
    name,
    modified,
});
const names = (files: FoundFile[]) => files.map((f) => f.name);

describe("booksToImport", () => {
    test("takes books and shelves, and leaves bundles and other files", () => {
        const found = [
            file("A.bloompub"),
            file("B.bloomd"),
            file("C.bloomshelf"),
            file("D.bloompub.enc"),
            file("E.bloombundle"),
            file("something.modified"),
            file("deviceId.json"),
        ];
        expect(names(booksToImport(found, new Map()))).toEqual([
            "A.bloompub",
            "B.bloomd",
            "C.bloomshelf",
            "D.bloompub.enc",
        ]);
    });

    test("skips a book whose copy in the books folder is as new or newer, and takes one whose copy is older", () => {
        const found = [file("Same.bloompub", 100), file("Newer.bloompub", 100), file("Older.bloompub", 100)];
        const local = new Map([
            ["Same.bloompub", 100],
            ["Newer.bloompub", 200],
            ["Older.bloompub", 50],
        ]);
        expect(names(booksToImport(found, local))).toEqual(["Older.bloompub"]);
    });

    test("compares a .bloomd with the .bloompub that it is saved as", () => {
        const local = new Map([["Moon.bloompub", 100]]);
        expect(booksToImport([file("Moon.bloomd", 100)], local)).toEqual([]);
    });

    test("of files that would be saved under one name, imports only the newest", () => {
        const found = [
            file("Moon.bloompub", 100),
            file("Moon.bloomd", 300),
            file("Moon.bloompub", 200, "Bloom/old"),
        ];
        expect(booksToImport(found, new Map())).toEqual([file("Moon.bloomd", 300)]);
    });

    test("skips a file imported before, but not a later version of it", () => {
        const before = file("Moon.bloompub", 100);
        const imported = new Set([importedKey(before)]);
        expect(booksToImport([before], new Map(), imported)).toEqual([]);
        const changed = file("Moon.bloompub", 200);
        expect(booksToImport([changed], new Map(), imported)).toEqual([changed]);
    });

    test("gives the books oldest first, so that the newest is added last", () => {
        const found = [file("C.bloompub", 300), file("A.bloompub", 100), file("B.bloompub", 200)];
        expect(names(booksToImport(found, new Map()))).toEqual(["A.bloompub", "B.bloompub", "C.bloompub"]);
    });
});

describe("offerOldBloomFolder", () => {
    test("offers on the first run when the Bloom folder exists and the app may not read it", () => {
        expect(offerOldBloomFolder({ firstRun: true, folderExists: true, hasAccess: false })).toBe(true);
    });

    test.each([
        ["a later run", { firstRun: false, folderExists: true, hasAccess: false }],
        ["no Bloom folder", { firstRun: true, folderExists: false, hasAccess: false }],
        ["access already given", { firstRun: true, folderExists: true, hasAccess: true }],
    ])("does not offer with %s", (_case, state) => {
        expect(offerOldBloomFolder(state)).toBe(false);
    });
});
