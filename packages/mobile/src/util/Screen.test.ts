import { expect, test } from "vite-plus/test";
import { backAction, screenAt } from "./Screen";

test.each([
    ["file:///cache/web/index.html?booksUrlRoot=file%3A%2F%2F", "book-list"],
    [
        "file:///cache/web/bloom-player/bloomplayer.htm?url=file%3A%2F%2F",
        "book",
    ],
    ["https://alpha.bloomlibrary.org/app-hosted-v1/langs", "library"],
    // Bloom Library shows its books in a Bloom Player of its own.
    ["https://bloomlibrary.org/bloom-player/bloomplayer.htm", "library"],
    ["about:blank", "book-list"],
])("%s is the %s screen", (url, screen) => {
    expect(screenAt(url)).toBe(screen);
});

test.each([
    ["book-list", "leave-app"],
    ["book", "show-book-list"],
    ["library", "back-in-library"],
] as const)("Back on the %s screen does %s", (screen, action) => {
    expect(backAction(screen)).toBe(action);
});
