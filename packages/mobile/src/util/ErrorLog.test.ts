import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

const { files } = vi.hoisted(() => ({ files: new Map<string, string>() }));
// A file system in memory, with the parts of expo-file-system's File that the log uses.
vi.mock("expo-file-system", () => ({
    Paths: { document: { uri: "file:///documents" } },
    Directory: class {
        create() {}
    },
    File: class {
        uri: string;
        constructor(folder: string, name: string) {
            this.uri = `${folder}/${name}`;
        }
        get exists() {
            return files.has(this.uri);
        }
        textSync() {
            return files.get(this.uri)!;
        }
        get size() {
            return files.get(this.uri)?.length ?? 0;
        }
        writeSync(text: string, options?: { append?: boolean }) {
            files.set(this.uri, (options?.append ? files.get(this.uri)! : "") + text);
        }
    },
}));

import {
    appendEntry,
    errorWithStack,
    errorLogFile,
    formatEntry,
    logError,
    writeToErrorLog,
} from "./ErrorLog";

const at = (seconds: number) => new Date(Date.UTC(2026, 11, 19, 10, 0, seconds));

beforeEach(() => {
    files.clear();
    vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
    vi.useRealTimers();
});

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

describe("the log in its file", () => {
    test("each write adds an entry with the time it was written, after the ones before it", () => {
        vi.useFakeTimers();
        vi.setSystemTime(at(0));
        writeToErrorLog("first");
        vi.setSystemTime(at(1));
        writeToErrorLog("second");
        expect(files.get(errorLogFile().uri)).toBe(formatEntry("first", at(0)) + formatEntry("second", at(1)));
    });

    test("a log that grows past 150 KB is trimmed to its newest 100 KB of whole entries", () => {
        vi.useFakeTimers();
        vi.setSystemTime(at(0));
        const old = formatEntry("x".repeat(1000), at(0));
        // Just past the size at which the next write trims the log.
        files.set(errorLogFile().uri, old.repeat(Math.ceil(150_000 / old.length)));
        writeToErrorLog("newest");
        const log = files.get(errorLogFile().uri)!;
        expect(log.length).toBeLessThanOrEqual(100_000);
        expect(log.startsWith("== ")).toBe(true);
        expect(log.endsWith(formatEntry("newest", at(0)))).toBe(true);
    });

    test("a write below 150 KB appends its entry and keeps the whole log", () => {
        vi.useFakeTimers();
        vi.setSystemTime(at(0));
        const old = formatEntry("x".repeat(1000), at(0)).repeat(120);
        files.set(errorLogFile().uri, old);
        writeToErrorLog("newest");
        expect(files.get(errorLogFile().uri)).toBe(old + formatEntry("newest", at(0)));
    });

    test("is named for Bloom Reader and kept in the app's documents folder", () => {
        expect(errorLogFile().uri).toBe("file:///documents/bloomreader-errors.log");
    });

    test("logError writes the message to the log and to the console", () => {
        logError("Could not save the book collection: full");
        expect(files.get(errorLogFile().uri)).toContain("\nCould not save the book collection: full\n\n");
        expect(console.warn).toHaveBeenCalledWith("Could not save the book collection: full");
    });

    test("a log that cannot be written does not throw", () => {
        const writeSync = vi.spyOn(errorLogFile(), "writeSync").mockImplementation(() => {
            throw new Error("disk full");
        });
        expect(() => writeToErrorLog("lost")).not.toThrow();
        writeSync.mockRestore();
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
