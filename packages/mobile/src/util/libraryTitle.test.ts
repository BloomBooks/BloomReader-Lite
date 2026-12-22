import { expect, test } from "vite-plus/test";
import { libraryTitle } from "./libraryTitle";

test("is the page's title", () => {
    expect(libraryTitle("Choose a language", "https://alpha.bloomlibrary.org/app-hosted-v1/langs")).toBe(
        "Choose a language"
    );
});

test.each([
    ["no title", undefined],
    ["an empty title", ""],
    ["its address as its title", "alpha.bloomlibrary.org/app-hosted-v1/langs"],
])("is Bloom Reader for a page with %s", (_, title) => {
    expect(libraryTitle(title, "https://alpha.bloomlibrary.org/app-hosted-v1/langs")).toBe("Bloom Reader");
});
