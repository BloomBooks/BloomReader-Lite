import { describe, expect, test } from "vite-plus/test";
import { openedFileKind, downloadOf, repeatedDownloadOf, savedFileName } from "./openedFiles";

describe("openedFileKind", () => {
    test.each([
        ["The Moon.bloompub", "book"],
        ["The Moon.bloomd", "book"],
        ["THE MOON.BLOOMPUB", "book"],
        ["The Moon.bloompub.enc", "book"],
        ["The Moon.bloomd.enc", "book"],
        ["animals.bloomshelf", "shelf"],
        ["animals.bloomshelf.enc", "shelf"],
        ["Shared books.bloombundle", "bundle"],
        ["Shared books.bloombundle.enc", "bundle"],
        ["/storage/emulated/0/Download/v1.2.bloompub", "book"],
    ] as const)("%s is a %s", (name, kind) => {
        expect(openedFileKind(name)).toBe(kind);
    });

    test.each(["photo.jpg", "book.zip", "bloompub", "The Moon.bloompub.zip", "notes.enc", ""])(
        "%s is not a Bloom Reader file",
        (name) => {
            expect(openedFileKind(name)).toBeUndefined();
        }
    );
});

describe("savedFileName", () => {
    test.each([
        ["The Moon.bloompub", "The Moon.bloompub"],
        ["The Moon.bloomd", "The Moon.bloompub"],
        ["The Moon.BLOOMD", "The Moon.bloompub"],
        ["The Moon.bloompub.enc", "The Moon.bloompub"],
        ["The Moon.bloomd.enc", "The Moon.bloompub"],
        ["animals.bloomshelf.ENC", "animals.bloomshelf"],
        ["some/folder/animals.bloomshelf", "animals.bloomshelf"],
    ])("%s is saved as %s", (name, saved) => {
        expect(savedFileName(name)).toBe(saved);
    });
});

describe("repeatedDownloadOf", () => {
    test.each([
        ["The Moon (1).bloompub", "The Moon.bloompub"],
        ["The Moon (2) (3).bloompub", "The Moon (2).bloompub"],
        ["Moon(1).bloompub", "Moon.bloompub"],
        // As in the existing Bloom Reader, the last space goes even when no space comes before the "(".
        ["The Moon(1).bloompub", "The.bloompub"],
    ])("of %s is %s, as the existing Bloom Reader's FixDuplicate finds it", (name, original) => {
        expect(repeatedDownloadOf(name)).toBe(original);
    });

    test("is none for a name with no (", () => {
        expect(repeatedDownloadOf("The Moon.bloompub")).toBeUndefined();
    });
});

test.each([
    ["Owl.bloompub", "Owl.bloompub", 0],
    ["Owl (1).bloompub", "Owl.bloompub", 1],
    ["My Owl(12).bloompub", "My Owl.bloompub", 12],
    ["Owl (2) and Moon.bloompub", "Owl (2) and Moon.bloompub", 0],
    ["Owl (big).bloompub", "Owl (big).bloompub", 0],
    ["Owl (big) (1).bloompub", "Owl (big).bloompub", 1],
])("downloadOf: %s is a download of %s, number %i", (name, of, number) => {
    expect(downloadOf(name)).toEqual({ of, number });
});
