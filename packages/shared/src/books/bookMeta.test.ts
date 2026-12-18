import { describe, expect, test } from "vite-plus/test";
import {
    featuresFromFiles,
    hasAudioSentences,
    listedFeatures,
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

    test("gives bloomdVersion 0 when meta.json has none", () => {
        const meta = parseBookMeta(
            JSON.stringify({ title: "Old", allTitles: '{"en":"Old"}' })
        );
        expect(meta.bloomdVersion).toBe(0);
        expect(meta.tags).toBeUndefined();
    });

    test.each([
        ["not JSON", "{"],
        ["no allTitles", JSON.stringify({ title: "x" })],
        ["allTitles that is not JSON", JSON.stringify({ allTitles: "{" })],
    ])("throws for meta.json with %s", (_, json) => {
        expect(() => parseBookMeta(json)).toThrow();
    });
});

describe("a book's features", () => {
    const meta = parseBookMeta(metaJson);

    test("are the ones meta.json lists, for bloomdVersion 1 or later", () => {
        expect(listedFeatures(meta)).toEqual(["talkingBook", "quiz"]);
    });

    test.each([
        ["an older book", { ...meta, bloomdVersion: 0 }],
        ["a book whose meta.json lists none", { ...meta, features: undefined }],
    ])("must be found in the files of %s", (_, olderMeta) => {
        expect(listedFeatures(olderMeta)).toBeUndefined();
    });

    test("found in the files are talkingBook when the book has audio, and none otherwise", () => {
        expect(featuresFromFiles(true)).toEqual(["talkingBook"]);
        expect(featuresFromFiles(false)).toEqual([]);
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
