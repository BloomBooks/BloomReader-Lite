import { describe, expect, test } from "vite-plus/test";
import { openedFileKind, savedFileName } from "./openedFiles";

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
