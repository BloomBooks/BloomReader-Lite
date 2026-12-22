import fs from "node:fs";
import path from "node:path";
import { createIntl } from "react-intl";
import { expect, test } from "vite-plus/test";
import { androidStringsToIcu } from "./androidStringsToIcu.mts";

const messages = androidStringsToIcu(
    fs.readFileSync(path.join(import.meta.dirname, "fixtures/strings.xml"), "utf8"),
);
const intl = createIntl({ locale: "en", messages, onError: (e) => { throw e; } });
const format = (id: string, values?: Record<string, string | number>) => intl.formatMessage({ id }, values);

test("an Android string's escapes and entities are undone", () => {
    expect(format("plain")).toBe("Delete now");
    expect(format("escapes")).toBe(`Don't say "no" & mean it`);
});

test("Android's format specifiers become numbered ICU arguments", () => {
    expect(messages.numbered).toBe(`Found "{1}" from "{2}", requesting…`);
    expect(format("numbered", { 1: "Moon", 2: "Office" })).toBe(`Found "Moon" from "Office", requesting…`);
    expect(format("reordered", { 1: "a", 2: "b" })).toBe("b, then a");
    expect(format("unnumbered", { 1: "x", 2: 3 })).toBe("Downloading x of 3");
    expect(format("width", { 1: "Office" })).toBe("Looking on network Office…");
    expect(format("percent")).toBe("100% done");
});

test("unescaped quotes are dropped and white space collapses, as Android does", () => {
    expect(format("quoted", { 1: "Moon" })).toBe("Read the book Moon.");
    expect(format("spaces")).toBe("Two lines");
});

test("markup is dropped and ICU's special characters stay literal", () => {
    expect(format("markup")).toBe("Share the link on the store");
    expect(format("braces")).toBe("Use {curly} braces <here>");
    expect(format("adjacent")).toBe("{{x}} and {}");
});

test("strings that are not translatable, and comments, are skipped", () => {
    expect(Object.keys(messages)).not.toContain("url");
    expect(Object.keys(messages)).not.toContain("commented_out");
    expect(messages.empty).toBe("");
});

test("a string array is skipped without swallowing the string after it", () => {
    expect(Object.keys(messages)).not.toContain("list");
    expect(format("after_array")).toBe("After the array");
});

test("Android plurals become an ICU plural on the first argument", () => {
    expect(format("books", { 1: 1, 2: "x" })).toBe("1 book in #x");
    expect(format("books", { 1: 5, 2: "x" })).toBe("5 books in #x");
});

test("drops a link's markup, or with keepLinks keeps it as the rich-text tag <a> without its href", () => {
    const xml = `<resources><string name="x">Update the <a href="https://example.org/?a=1&amp;b={2}">WebView\\'s app</a>, {now}.</string></resources>`;
    expect(androidStringsToIcu(xml)).toEqual({ x: "Update the WebView''s app, '{'now'}'." });
    expect(androidStringsToIcu(xml, { keepLinks: true })).toEqual({ x: "Update the <a>WebView''s app</a>, '{'now'}'." });
});
