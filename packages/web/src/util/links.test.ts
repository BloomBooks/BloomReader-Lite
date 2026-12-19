import { expect, test } from "vite-plus/test";
import { findLinks } from "./links";

test.each([
    ["Learn more at sil.org", [{ text: "Learn more at " }, { text: "sil.org", url: "http://sil.org" }]],
    [
        "Learn more at bloomlibrary.org.",
        [
            { text: "Learn more at " },
            { text: "bloomlibrary.org", url: "http://bloomlibrary.org" },
            { text: "." },
        ],
    ],
    [
        "Support:\nhttps://community.software.sil.org/c/bloom\n",
        [
            { text: "Support:\n" },
            {
                text: "https://community.software.sil.org/c/bloom",
                url: "https://community.software.sil.org/c/bloom",
            },
            { text: "\n" },
        ],
    ],
    [
        "(github.com/bloombooks/bloom-player): SIL",
        [
            { text: "(" },
            {
                text: "github.com/bloombooks/bloom-player",
                url: "http://github.com/bloombooks/bloom-player",
            },
            { text: "): SIL" },
        ],
    ],
    [
        "Write to someone@example.org today",
        [
            { text: "Write to " },
            { text: "someone@example.org", url: "mailto:someone@example.org" },
            { text: " today" },
        ],
    ],
])("finds the links in %j", (text, pieces) => {
    expect(findLinks(text)).toEqual(pieces);
});

test.each([
    "3.4\nSupport Bloom 6.2 Games.",
    "Handle .bloompub files.",
    "As of March 2022, about 1,631 projects, e.g. this one.",
])("finds no link in %j", (text) => {
    expect(findLinks(text)).toEqual([{ text }]);
});
