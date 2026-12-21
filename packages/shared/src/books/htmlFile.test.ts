import { describe, expect, test } from "vite-plus/test";
import { htmlFileOfBook, htmlFileToRead } from "./htmlFile";

describe("htmlFileOfBook", () => {
    test("is the first file whose name ends in .htm", () => {
        expect(
            htmlFileOfBook([
                "meta.json",
                "book.html",
                "The Moon & the Cap.htm",
                "thumbnail.jpg",
                "other.htm",
            ])
        ).toBe("The Moon & the Cap.htm");
    });

    test.each([
        ["no HTML file", ["meta.json", "thumbnail.jpg"]],
        ["only an .html file", ["book.html"]],
        ["only a name in other case", ["BOOK.HTM"]],
    ])("is undefined for a book with %s", (_, names) => {
        expect(htmlFileOfBook(names)).toBeUndefined();
    });
});

describe("htmlFileToRead", () => {
    test("is the first file whose name ends in .htm or .html", () => {
        expect(htmlFileToRead(["meta.json", "book.html", "other.htm"])).toBe(
            "book.html"
        );
        expect(htmlFileToRead(["meta.json", "book.htm"])).toBe("book.htm");
    });

    test("is undefined for a book with no HTML file", () => {
        expect(htmlFileToRead(["meta.json", "BOOK.HTM"])).toBeUndefined();
    });
});
