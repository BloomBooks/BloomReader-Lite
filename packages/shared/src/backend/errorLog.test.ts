import { describe, expect, test } from "vite-plus/test";
import { appendEntry, errorWithStack, formatEntry } from "./errorLog";

const at = (seconds: number) => new Date(Date.UTC(2026, 11, 19, 10, 0, seconds));

describe("an entry", () => {
    test("is a line with its time, the message and a blank line", () => {
        expect(formatEntry("Could not read x.bloompub", at(5))).toBe(
            "== 2026-12-19T10:00:05.000Z ==\nCould not read x.bloompub\n\n"
        );
    });
});

describe("the log's bound", () => {
    const entries = (count: number) =>
        Array.from({ length: count }, (_, i) => formatEntry(`message ${i}`, at(i)));

    test("an entry is added after the ones before it", () => {
        const [first, second] = entries(2);
        expect(appendEntry(first, second, 1000)).toBe(first + second);
    });

    test("the oldest entries are dropped, whole, until the log fits", () => {
        const all = entries(5);
        const log = all.slice(0, 4).join("");
        // Each entry is the same length, so room for three keeps the newest three.
        const kept = appendEntry(log, all[4], all[0].length * 3);
        expect(kept).toBe(all.slice(2).join(""));
    });

    test("a line in a message that looks like the start of an entry does not split it", () => {
        const tricky = formatEntry("== not a time ==\nmore", at(1));
        const newest = formatEntry("newest", at(2));
        expect(appendEntry(tricky, newest, newest.length)).toBe(newest);
    });

    test("an entry longer than the whole log keeps its start", () => {
        const long = formatEntry("x".repeat(500), at(0));
        expect(appendEntry(entries(1)[0], long, 100)).toBe(long.slice(0, 100));
    });
});

describe("errorWithStack", () => {
    test("gives an Error's name, message and stack", () => {
        const error = new TypeError("x is undefined");
        error.stack = "TypeError: x is undefined\n    at read (book.js:1)";
        expect(errorWithStack(error)).toBe("TypeError: x is undefined\n    at read (book.js:1)");
    });

    test("adds the name and message to a stack that has only the calls", () => {
        const error = new Error("boom");
        error.stack = "read@book.js:1";
        expect(errorWithStack(error)).toBe("Error: boom\nread@book.js:1");
    });

    test("gives anything else that was thrown as text", () => {
        expect(errorWithStack("gone")).toBe("gone");
        expect(errorWithStack(undefined)).toBe("undefined");
    });
});
