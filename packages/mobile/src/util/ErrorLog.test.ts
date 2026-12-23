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

import { formatEntry } from "bloom-reader-shared/backend/errorLog";
import { errorLogFile, logError, writeToErrorLog } from "./ErrorLog";

const at = (seconds: number) => new Date(Date.UTC(2026, 11, 19, 10, 0, seconds));

beforeEach(() => {
    files.clear();
    vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
    vi.useRealTimers();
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
