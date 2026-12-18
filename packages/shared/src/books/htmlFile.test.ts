import { expect, test } from "vite-plus/test";
import { htmlFileOfBook } from "./htmlFile";

test("is the first file whose name ends in .htm", () => {
    expect(
        htmlFileOfBook([
            "meta.json",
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
