import { describe, expect, test, vi } from "vite-plus/test";
import {
    bookFeatures,
    hasAudioSentences,
    parseBookMeta,
    storedBook,
} from "./bookMeta";

const metaJson = JSON.stringify({
    title: "The Moon and the Cap",
    allTitles: '{"en":"The Moon\nand the Cap","fr":"La lune et la casquette"}',
    tags: ["topic:Story Book"],
    features: ["talkingBook", "quiz"],
    bloomdVersion: 1,
    brandingProjectName: "Sample-Book",
});

describe("parseBookMeta", () => {
    test("reads allTitles, which is JSON in a string, with each newline read as a space", () => {
        expect(parseBookMeta(metaJson)).toEqual({
            title: "The Moon and the Cap",
            allTitles: {
                en: "The Moon and the Cap",
                fr: "La lune et la casquette",
            },
            tags: ["topic:Story Book"],
            features: ["talkingBook", "quiz"],
            bloomdVersion: 1,
            brandingProjectName: "Sample-Book",
        });
    });

    test("reads the fields that the Download Book analytics event names, when they are text", () => {
        const meta = parseBookMeta(
            JSON.stringify({
                allTitles: "{}",
                bookInstanceId: "a1b2",
                originalTitle: "La lune",
                publisher: "SIL",
                originalPublisher: 7,
            })
        );
        expect(meta).toMatchObject({ bookInstanceId: "a1b2", originalTitle: "La lune", publisher: "SIL" });
        expect(meta.originalPublisher).toBeUndefined();
    });

    test("gives bloomdVersion 0 when meta.json has none", () => {
        const meta = parseBookMeta(
            JSON.stringify({ title: "Old", allTitles: '{"en":"Old"}' })
        );
        expect(meta.bloomdVersion).toBe(0);
        expect(meta.tags).toBeUndefined();
    });

    test.each([
        ["is missing", undefined],
        ["is not JSON", "{"],
        ["is not an object", "[1]"],
        ["has no allTitles", JSON.stringify({ tags: ["bookshelf:x"] })],
        ["has allTitles that is not JSON", JSON.stringify({ allTitles: "{" })],
    ])("reads a book whose meta.json %s, as the existing Bloom Reader does, with no title and no titles", (_, json) => {
        const meta = parseBookMeta(json);
        expect(meta.title).toBe("");
        expect(meta.allTitles).toEqual({});
        expect(meta.bloomdVersion).toBe(0);
    });

    test("keeps the title of a meta.json that has no allTitles, and only the titles in allTitles that are text", () => {
        expect(parseBookMeta(JSON.stringify({ title: "Owl" }))).toMatchObject({ title: "Owl", allTitles: {} });
        expect(parseBookMeta(JSON.stringify({ allTitles: '{"en":"Owl","fr":5}' })).allTitles).toEqual({ en: "Owl" });
    });
});

describe("bookFeatures", () => {
    const meta = parseBookMeta(metaJson);
    const hasAudio = vi.fn(async () => true);

    test("are the ones meta.json lists, for bloomdVersion 1 or later, without looking for audio", async () => {
        hasAudio.mockClear();
        await expect(bookFeatures(meta, hasAudio)).resolves.toEqual([
            "talkingBook",
            "quiz",
        ]);
        expect(hasAudio).not.toHaveBeenCalled();
    });

    test.each([
        ["an older book", { ...meta, bloomdVersion: 0 }],
        ["a book whose meta.json lists none", { ...meta, features: undefined }],
    ])("of %s are talkingBook when it has audio, and none otherwise", async (_, olderMeta) => {
        await expect(bookFeatures(olderMeta, async () => true)).resolves.toEqual([
            "talkingBook",
        ]);
        await expect(bookFeatures(olderMeta, async () => false)).resolves.toEqual(
            []
        );
    });

    test("a talking book's HTML has audio-sentence", () => {
        expect(
            hasAudioSentences('<span class="audio-sentence" id="i1">Hi</span>')
        ).toBe(true);
        expect(hasAudioSentences("<p>Hi</p>")).toBe(false);
    });
});

test("storedBook takes the fields of meta.json and what the backend found", () => {
    expect(
        storedBook({
            filepath: "file:///Books/Moon.bloompub",
            meta: parseBookMeta(metaJson),
            features: ["talkingBook"],
            thumbPath: "file:///thumbs/Moon.jpg",
            modifiedAt: 7,
        })
    ).toEqual({
        filepath: "file:///Books/Moon.bloompub",
        title: "The Moon and the Cap",
        allTitles: {
            en: "The Moon and the Cap",
            fr: "La lune et la casquette",
        },
        tags: ["topic:Story Book"],
        features: ["talkingBook"],
        thumbPath: "file:///thumbs/Moon.jpg",
        modifiedAt: 7,
        brandingProjectName: "Sample-Book",
        bloomdVersion: 1,
    });
});

test.each([
    ["no title", {}],
    ["an empty title", { title: "" }],
    ["no meta.json", undefined],
])("storedBook names a book whose meta.json has %s by its file name, decoded and without the extension", (_, title) => {
    const titleOf = (filepath: string) =>
        storedBook({
            filepath,
            meta: parseBookMeta(title && JSON.stringify({ allTitles: "{}", ...title })),
            features: [],
            thumbPath: undefined,
            modifiedAt: 1,
        }).title;
    expect(titleOf("file:///Books/The%20Moon.bloompub")).toBe("The Moon");
    expect(titleOf("file:///Books/Old.bloomd")).toBe("Old");
    expect(titleOf("file:///Books/LOUD.BLOOMPUB")).toBe("LOUD");
});