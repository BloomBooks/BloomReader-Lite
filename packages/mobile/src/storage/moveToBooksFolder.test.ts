import { beforeEach, expect, test, vi } from "vite-plus/test";

const { BOOKS, ARRIVING, files, state } = vi.hoisted(() => ({
    BOOKS: "file:///app/Books",
    ARRIVING: "file:///app/arriving",
    // The files on the device, with their content.
    files: new Map<string, string>(),
    // The app is killed in the middle of the move into this folder, once the file that it replaces is deleted.
    state: { killedMovingInto: undefined as string | undefined },
}));
vi.mock("expo-file-system", () => {
    class File {
        constructor(public uri: string) {}
        get exists() {
            return files.has(this.uri);
        }
        writeSync(text: string) {
            files.set(this.uri, text);
        }
        textSync() {
            return files.get(this.uri);
        }
        get name() {
            return decodeURIComponent(this.uri.slice(this.uri.lastIndexOf("/") + 1));
        }
        // As in expo-file-system: it deletes the file at the destination, and then renames.
        async move(to: File, { overwrite }: { overwrite?: boolean } = {}) {
            if (files.has(to.uri) && !overwrite) throw new Error("Destination already exists");
            files.delete(to.uri);
            if (state.killedMovingInto && to.uri.startsWith(state.killedMovingInto)) throw new Error("killed");
            files.set(to.uri, files.get(this.uri)!);
            files.delete(this.uri);
        }
    }
    class Directory {
        constructor(public uri: string) {}
        get exists() {
            return this.list().length > 0;
        }
        list() {
            return [...files.keys()].filter((uri) => uri.startsWith(`${this.uri}/`)).map((uri) => new File(uri));
        }
    }
    return { File, Directory };
});
// The system's downloads, each of which arrives at once.
vi.mock("react-native-blob-util", () => ({
    background: {},
    config: ({ path }: { path: string }) => ({
        fetch: () => {
            files.set(`file://${encodeURI(path)}`, "downloaded");
            return Object.assign(Promise.resolve(), { progress: () => {}, cancel: async () => {} });
        },
    }),
}));
vi.mock("../constants/Locations", () => ({
    Locations: { BooksFolder: BOOKS, ArrivingFolder: ARRIVING, DownloadsFolder: "file:///app/bl-downloads" },
}));
vi.mock("../util/FileUtil", () => ({
    ensureFolder: () => {},
    listEntryNames: () => [],
    safeUnlink: (path: string) => {
        for (const uri of files.keys()) if (uri === path || uri.startsWith(`${path}/`)) files.delete(uri);
    },
}));

import { createBookDownloader } from "./downloadBook";
import { finishMovesToBooksFolder, moveToBooksFolder } from "./moveToBooksFolder";

const NEW = "file:///cache/import/1/The%20Moon.bloompub";

beforeEach(() => {
    files.clear();
    files.set(NEW, "new");
    files.set(`${BOOKS}/The%20Moon.bloompub`, "old");
    state.killedMovingInto = undefined;
});

test("moves a file in place of the one with that name, and gives its new path", async () => {
    await expect(moveToBooksFolder(NEW, "The Moon.bloompub")).resolves.toBe(`${BOOKS}/The%20Moon.bloompub`);
    expect([...files]).toEqual([[`${BOOKS}/The%20Moon.bloompub`, "new"]]);
});

test("when the app is killed after the old file is deleted, the next start puts the new one in place", async () => {
    state.killedMovingInto = BOOKS;
    await expect(moveToBooksFolder(NEW, "The Moon.bloompub")).rejects.toThrow("killed");
    expect(files.has(`${BOOKS}/The%20Moon.bloompub`)).toBe(false);

    state.killedMovingInto = undefined;
    await finishMovesToBooksFolder();
    expect([...files]).toEqual([[`${BOOKS}/The%20Moon.bloompub`, "new"]]);
});

test("when the app is killed before the new file has left the cache, the old one stays", async () => {
    state.killedMovingInto = ARRIVING;
    await expect(moveToBooksFolder(NEW, "The Moon.bloompub")).rejects.toThrow("killed");
    state.killedMovingInto = undefined;
    await finishMovesToBooksFolder();
    expect(files.get(`${BOOKS}/The%20Moon.bloompub`)).toBe("old");
});

test("a book downloaded after a move that failed is not undone at the next start", async () => {
    state.killedMovingInto = BOOKS;
    await expect(moveToBooksFolder(NEW, "The Moon.bloompub")).rejects.toThrow("killed");
    state.killedMovingInto = undefined;

    const bookPath = `${BOOKS}/The%20Moon.bloompub`;
    const callbacks = { onProgress: () => {}, check: async () => {} };
    await createBookDownloader().download({ url: "https://example.org/Moon.bloompub", bookPath }, callbacks).done;
    await finishMovesToBooksFolder();
    expect([...files]).toEqual([[bookPath, "downloaded"]]);
});

test("two files of one name that arrive together do not disturb each other", async () => {
    files.set("file:///cache/import/2/a", "newest");
    await Promise.all([
        moveToBooksFolder(NEW, "The Moon.bloompub"),
        moveToBooksFolder("file:///cache/import/2/a", "The Moon.bloompub"),
    ]);
    expect([...files]).toEqual([[`${BOOKS}/The%20Moon.bloompub`, "newest"]]);
});
