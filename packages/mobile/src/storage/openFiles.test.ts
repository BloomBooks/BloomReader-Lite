import { unpackBundle } from "bloom-reader-shared/books/bundle";
import type { BookOrShelf } from "bloom-reader-shared/models/BookOrShelf";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

// The opener's own device uses these. The tests give it a fake device instead.
vi.mock("../constants/appFolder", () => ({ appFolder: "file:///documents" }));
vi.mock("./sdCard", () => ({ sdCardBooks: {}, isReadInPlace: () => false }));
vi.mock("expo-file-system", () => ({ File: class {}, FileMode: {} }));
vi.mock("../constants/Locations", () => ({ Locations: {} }));
vi.mock("../models/BookCollection", () => ({}));
vi.mock("../util/FileUtil", () => ({ safeUnlink: () => {} }));
vi.mock("../util/fileDisplayName", () => ({ fileDisplayName: () => "" }));
vi.mock("./BookStorage", () => ({ bookInstanceIdOf: () => {}, checkBookFile: () => {}, checkShelfFile: () => {} }));

import { createFileOpener, ImportDevice } from "./openFiles";

// The bundle that the shared tests read: GNU tar, with "First Book.bloompub", a .bloomd with a long name,
// "animals.bloomshelf", "readme.txt" and "sub/Big.bloompub".
const gnuBundle = new Uint8Array(
    readFileSync(
        new URL("../../../shared/src/books/fixtures/gnu-long-names.bloombundle", import.meta.url)
    )
);
const LONG_BOOK =
    "A book whose title is long enough that its file name needs more than the hundred bytes of a tar header";

const BOOKS = "file:///books";
const bytes = (text: string) => new TextEncoder().encode(text);
// The error that the device gives when it is full.
const noSpace = () => new Error("write failed: ENOSPC (No space left on device)");

/**
 * A device whose files are in memory. Any file whose content is "bad" fails its check, and a book whose content starts
 * with "id:" has the rest, up to any "|", as its bookInstanceId.
 */
function fakeDevice() {
    // The files that other apps offer, by URI, with their names and when they last changed (0 when unknown).
    const sent = new Map<string, { name: string; content: Uint8Array; modified: number }>();
    // The device's own files, by path, and its folders.
    const files = new Map<string, Uint8Array>();
    // When each file in the books folder last changed, by path; 1 when not set.
    const modified = new Map<string, number>();
    const folders = new Set<string>();
    let folderCount = 0;
    const check = async (path: string) => {
        if (new TextDecoder().decode(files.get(path)) === "bad") throw new Error("unreadable");
    };
    const idOf = (path: string) => {
        const text = new TextDecoder().decode(files.get(path));
        return text.startsWith("id:") ? text.slice(3).split("|")[0] : undefined;
    };
    const d = {
        nameOf: (uri: string) => sent.get(uri)?.name ?? "",
        pickFile: vi.fn<ImportDevice["pickFile"]>(),
        newFolder: () => {
            const folder = `file:///cache/import/${++folderCount}`;
            folders.add(folder);
            return folder;
        },
        modifiedOf: (uri: string) => sent.get(uri)?.modified ?? 0,
        inBooksFolder: (name: string) => {
            const path = `${BOOKS}/${encodeURIComponent(name)}`;
            return files.has(path) ? { path, modified: modified.get(path) ?? 1 } : undefined;
        },
        bookIdOf: vi.fn(async (path: string) => idOf(path)),
        copy: async (uri: string, toPath: string) => {
            const file = sent.get(uri);
            if (!file) throw new Error("The other app took the file back.");
            files.set(toPath, file.content);
        },
        unpackBundle: (bundlePath: string, folder: string, onWhole: (name: string) => Promise<void>) => {
            const bundle = files.get(bundlePath)!;
            let offset = 0;
            return unpackBundle(
                async (length) => bundle.subarray(offset, (offset += length)),
                (name) => {
                    const path = `${folder}/${encodeURIComponent(name)}`;
                    const chunks: Uint8Array[] = [];
                    return {
                        write: async (chunk) => {
                            chunks.push(chunk);
                        },
                        close: () => {
                            files.set(path, Buffer.concat(chunks));
                        },
                        remove: () => {
                            files.delete(path);
                        },
                    };
                },
                onWhole
            );
        },
        checkBook: vi.fn(async (path: string) => {
            await check(path);
            return idOf(path);
        }),
        checkShelf: vi.fn(check),
        moveToBooksFolder: async (path: string, name: string) => {
            const saved = `${BOOKS}/${encodeURIComponent(name)}`;
            files.set(saved, files.get(path)!);
            files.delete(path);
            return saved;
        },
        // As addFile does, a .bloomshelf is added as a shelf and anything else as a book.
        add: vi.fn(
            async (path: string): Promise<BookOrShelf> =>
                path.endsWith(".bloomshelf")
                    ? { id: path, label: [], name: decodeURIComponent(path), color: "ffffff", tags: [] }
                    : {
                          id: path,
                          title: decodeURIComponent(path),
                          allTitles: {},
                          features: [],
                          hasThumbnail: false,
                          modifiedAt: 1,
                          tags: [],
                      }
        ),
        asOneChange: vi.fn(async <T>(task: () => Promise<T>) => task()) as ImportDevice["asOneChange"],
        remove: (path: string) => {
            folders.delete(path);
            for (const file of files.keys())
                if (file.startsWith(`${path}/`)) files.delete(file);
        },
    } satisfies ImportDevice;
    /** The names of the files in the books folder. */
    const booksFolder = () =>
        [...files.keys()]
            .filter((path) => path.startsWith(`${BOOKS}/`))
            .map((path) => decodeURIComponent(path.slice(BOOKS.length + 1)))
            .sort();
    /** Whether the imports left any file or folder of their own. */
    const leftovers = () =>
        [...folders, ...[...files.keys()].filter((path) => !path.startsWith(`${BOOKS}/`))];
    const send = (uri: string, name: string, content: Uint8Array | string, sentModified = 0) =>
        sent.set(uri, {
            name,
            content: typeof content === "string" ? bytes(content) : content,
            modified: sentModified,
        });
    /** Puts a file in the books folder, as changed at a time. */
    const keep = (name: string, content: string, at = 1) => {
        const path = `${BOOKS}/${encodeURIComponent(name)}`;
        files.set(path, bytes(content));
        modified.set(path, at);
    };
    const text = (name: string) => new TextDecoder().decode(files.get(`${BOOKS}/${encodeURIComponent(name)}`));
    return { device: d, files, send, keep, text, booksFolder, leftovers };
}

let fake: ReturnType<typeof fakeDevice>;
let opener: ReturnType<typeof createFileOpener>;

beforeEach(() => {
    fake = fakeDevice();
    opener = createFileOpener(fake.device);
    vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("a file that another app sends", () => {
    test.each([
        ["The Moon.bloompub", "The Moon.bloompub"],
        ["The Moon.bloomd", "The Moon.bloompub"],
        ["The Moon.bloompub.enc", "The Moon.bloompub"],
        ["The Moon.bloomd.enc", "The Moon.bloompub"],
    ])("%s is added as the book %s, and highlighted", async (name, saved) => {
        fake.send("content://chat/1", name, "a book");
        const result = await opener.importFile("content://chat/1");
        expect(result).toMatchObject({ outcome: "added", item: { title: `${BOOKS}/${saved}` } });
        expect(fake.device.checkBook).toHaveBeenCalledOnce();
        expect(fake.booksFolder()).toEqual([saved]);
        expect(fake.leftovers()).toEqual([]);
    });

    test.each(["animals.bloomshelf", "animals.bloomshelf.enc"])(
        "%s is added as a shelf",
        async (name) => {
            fake.send("content://files/2", name, "{}");
            expect(await opener.importFile("content://files/2")).toMatchObject({
                outcome: "added",
                item: { name: `${BOOKS}/animals.bloomshelf` },
            });
            expect(fake.device.checkShelf).toHaveBeenCalledOnce();
            expect(fake.device.checkBook).not.toHaveBeenCalled();
            expect(fake.device.add.mock.calls).toEqual([[`${BOOKS}/animals.bloomshelf`]]);
            expect(fake.booksFolder()).toEqual(["animals.bloomshelf"]);
        }
    );

    test("takes the place of a book of the same name, as a download does", async () => {
        fake.files.set(`${BOOKS}/The%20Moon.bloompub`, bytes("old"));
        fake.send("content://chat/1", "The Moon.bloompub", "new");
        await opener.importFile("content://chat/1");
        expect(new TextDecoder().decode(fake.files.get(`${BOOKS}/The%20Moon.bloompub`))).toBe("new");
    });

    test.each([
        ["newer than the copy", 300],
        ["as new as the copy", 200],
        ["from a source that does not say when it changed", 0],
    ])("takes the place of a book of the same name when it is %s", async (_, sentAt) => {
        fake.keep("The Moon.bloompub", "old", 200);
        fake.send("content://chat/1", "The Moon.bloompub", "new", sentAt);
        await opener.importFile("content://chat/1");
        expect(fake.text("The Moon.bloompub")).toBe("new");
    });

    test.each([
        ["book", "The Moon.bloompub"],
        ["shelf", "animals.bloomshelf"],
    ])("leaves a %s of the same name that is newer, as the existing Bloom Reader means to, and highlights it", async (_, name) => {
        fake.keep(name, "{}", 200);
        fake.send("content://chat/1", name, "older", 100);
        expect(await opener.importFile("content://chat/1")).toMatchObject({
            outcome: "added",
            item: { id: `${BOOKS}/${encodeURIComponent(name)}` },
            keptNewer: true,
        });
        expect(fake.text(name)).toBe("{}");
        expect(fake.device.checkBook).not.toHaveBeenCalled();
        expect(fake.leftovers()).toEqual([]);
    });

    test.each([
        ["Owl (1).bloompub", "Owl.bloompub"],
        ["My Owl (12).bloompub", "My Owl.bloompub"],
        ["Owl(1).bloompub", "Owl.bloompub"],
    ])("named as a browser's repeated download, %s takes the place of %s when both are the same book", async (name, original) => {
        fake.keep(original, "id:owl-1");
        fake.send("content://downloads/1", name, "id:owl-1");
        expect(await opener.importFile("content://downloads/1")).toMatchObject({
            item: { id: `${BOOKS}/${encodeURIComponent(original)}` },
        });
        expect(fake.booksFolder()).toEqual([original]);
        expect(fake.leftovers()).toEqual([]);
        // The sent book's id comes from its check, so only the kept book is unzipped for its id.
        expect(fake.device.bookIdOf.mock.calls.map(([path]) => path)).toEqual([
            `${BOOKS}/${encodeURIComponent(original)}`,
        ]);
    });

    test("named as a browser's repeated download of the same book, leaves that book when it is newer, as the existing Bloom Reader means to", async () => {
        fake.keep("Owl.bloompub", "id:owl-1", 300);
        fake.send("content://bloom/1", "Owl (1).bloompub", "id:owl-1", 100);
        expect(await opener.importFile("content://bloom/1")).toMatchObject({
            outcome: "added",
            item: { id: `${BOOKS}/Owl.bloompub` },
            keptNewer: true,
        });
        expect(fake.booksFolder()).toEqual(["Owl.bloompub"]);
        expect(fake.leftovers()).toEqual([]);
    });

    test.each([
        ["a different book", "id:owl-2"],
        ["a book with no bookInstanceId", "no id"],
    ])("named as a browser's repeated download of %s is kept beside it", async (_, content) => {
        fake.keep("Owl.bloompub", "id:owl-1");
        fake.send("content://downloads/1", "Owl (1).bloompub", content);
        await opener.importFile("content://downloads/1");
        expect(fake.booksFolder()).toEqual(["Owl (1).bloompub", "Owl.bloompub"]);
    });

    test("that is not a Bloom Reader file is refused by its name, without being copied", async () => {
        fake.send("content://chat/1", "photo.jpg", "a book");
        expect(await opener.importFile("content://chat/1")).toEqual({
            outcome: "failed",
            fileName: "photo.jpg",
            problem: "notBloomFile",
        });
        expect(fake.leftovers()).toEqual([]);
        expect(fake.booksFolder()).toEqual([]);
    });

    test("that cannot be read is refused, leaves nothing behind and keeps the copy it would replace", async () => {
        fake.files.set(`${BOOKS}/The%20Moon.bloompub`, bytes("old"));
        fake.send("content://chat/1", "The Moon.bloompub", "bad");
        expect(await opener.importFile("content://chat/1")).toEqual({
            outcome: "failed",
            fileName: "The Moon.bloompub",
            problem: "unreadableBook",
        });
        expect(fake.leftovers()).toEqual([]);
        expect(new TextDecoder().decode(fake.files.get(`${BOOKS}/The%20Moon.bloompub`))).toBe("old");
        expect(fake.device.add).not.toHaveBeenCalled();
    });

    test("is refused when no folder can be made for it, as on a full device", async () => {
        fake.send("content://chat/1", "The Moon.bloompub", "a book");
        fake.device.newFolder = () => {
            throw noSpace();
        };
        await expect(opener.importFile("content://chat/1")).resolves.toEqual({
            outcome: "failed",
            fileName: "The Moon.bloompub",
            problem: "unreadableBook",
        });
        expect(fake.booksFolder()).toEqual([]);
    });

    test("that cannot be copied is refused as unreadable", async () => {
        fake.device.nameOf = () => "The Moon.bloompub";
        expect(await opener.importFile("content://gone/1")).toMatchObject({ problem: "unreadableBook" });
        expect(fake.leftovers()).toEqual([]);
    });
});

describe("a bundle", () => {
    test("adds every book and shelf in it, a .bloomd as a .bloompub, and nothing else", async () => {
        fake.send("content://chat/3", "Shared.bloombundle", gnuBundle);
        expect(await opener.importFile("content://chat/3")).toEqual({ outcome: "bundleAdded" });
        expect(fake.booksFolder()).toEqual(
            [`${LONG_BOOK}.bloompub`, "Big.bloompub", "First Book.bloompub", "animals.bloomshelf"].sort()
        );
        expect(fake.device.add).toHaveBeenCalledTimes(4);
        expect(fake.files.get(`${BOOKS}/Big.bloompub`)!.length).toBe(300000);
        expect(fake.leftovers()).toEqual([]);
    });

    test("takes the place of the books of the same names, even newer ones, as in the existing Bloom Reader", async () => {
        fake.keep("First Book.bloompub", "newer", 300);
        fake.send("content://chat/3", "Shared.bloombundle", gnuBundle, 100);
        await opener.importFile("content://chat/3");
        expect(fake.text("First Book.bloompub")).not.toBe("newer");
    });

    test.each([
        ["the same book, takes its place", "id:owl-1", ["Owl.bloompub"]],
        ["a different book, is kept beside it", "id:owl-2", ["Owl (1).bloompub", "Owl.bloompub"]],
        ["a book with no bookInstanceId, is kept beside it", "no id", ["Owl (1).bloompub", "Owl.bloompub"]],
    ])("whose book is named as a browser's repeated download of %s", async (_, content, booksFolder) => {
        fake.keep("Owl.bloompub", "id:owl-1", 300);
        fake.device.unpackBundle = async (_bundle, folder, onWhole) => {
            fake.files.set(`${folder}/${encodeURIComponent("Owl (1).bloompub")}`, bytes(content));
            await onWhole("Owl (1).bloompub");
            return ["Owl (1).bloompub"];
        };
        fake.send("content://chat/3", "Shared.bloombundle", gnuBundle, 100);
        expect(await opener.importFile("content://chat/3")).toEqual({ outcome: "bundleAdded" });
        expect(fake.booksFolder()).toEqual(booksFolder);
        expect(fake.device.add.mock.calls).toEqual([[`${BOOKS}/${encodeURIComponent(booksFolder[0])}`]]);
        // A bundle's book takes the place of a newer book, as in the existing Bloom Reader.
        if (booksFolder.length === 1) expect(fake.text("Owl.bloompub")).toBe(content);
        expect(fake.leftovers()).toEqual([]);
    });

    test.each([
        ["a different book, keeps both", "id:owl-2", { "Owl (1).bloompub": "id:owl-1", "Owl.bloompub": "id:owl-2" }],
        ["the same book, keeps one", "id:owl-1", { "Owl.bloompub": "id:owl-1" }],
    ])("whose repeated download comes before its own book of that name, which is %s", async (_, content, kept) => {
        fake.keep("Owl.bloompub", "id:owl-1");
        fake.device.unpackBundle = async (_bundle, folder, onWhole) => {
            for (const [name, text] of [
                ["Owl (1).bloompub", "id:owl-1"],
                ["Owl.bloompub", content],
            ]) {
                fake.files.set(`${folder}/${encodeURIComponent(name)}`, bytes(text));
                await onWhole(name);
            }
            return ["Owl (1).bloompub", "Owl.bloompub"];
        };
        fake.send("content://chat/4", "Shared.bloombundle", gnuBundle);
        expect(await opener.importFile("content://chat/4")).toEqual({ outcome: "bundleAdded" });
        expect(Object.fromEntries(fake.booksFolder().map((name) => [name, fake.text(name)]))).toEqual(kept);
        expect(fake.leftovers()).toEqual([]);
    });

    // Unpacks a bundle that holds these books, by name and bookInstanceId, in this order.
    const bundleOf = (...books: [name: string, content: string][]) => {
        fake.device.unpackBundle = async (_bundlePath, folder, onWhole) => {
            for (const [name, content] of books) {
                fake.files.set(`${folder}/${encodeURIComponent(name)}`, bytes(content));
                await onWhole(name);
            }
            return books.map(([name]) => name);
        };
        fake.send("content://chat/1", "books.bloombundle", "");
    };

    test.each([
        ["(1) then the first", [], ["Owl (1)", "Owl"], { "Owl (1)": "Owl (1)" }],
        ["the first then (1)", [], ["Owl", "Owl (1)"], { Owl: "Owl (1)" }],
        ["(10) then (2)", [], ["Owl (10)", "Owl (2)"], { "Owl (10)": "Owl (10)" }],
        ["(2) then (10)", [], ["Owl (2)", "Owl (10)"], { "Owl (2)": "Owl (10)" }],
        ["(1) then the first, on a phone that has the book", ["Owl"], ["Owl (1)", "Owl"], { Owl: "Owl (1)" }],
        ["the first then (1), on a phone that has the book", ["Owl"], ["Owl", "Owl (1)"], { Owl: "Owl (1)" }],
        ["(1) then the first, whose name ends in brackets", [], ["Owl (big) (1)", "Owl (big)"], { "Owl (big) (1)": "Owl (big) (1)" }],
        ["the first, whose name ends in brackets, then (1)", [], ["Owl (big)", "Owl (big) (1)"], { "Owl (big)": "Owl (big) (1)" }],
    ])("that holds one book twice, %s, keeps one, the last downloaded", async (_, kept, names, expected) => {
        // What follows the "|" tells one download from another.
        for (const name of kept) fake.keep(`${name}.bloompub`, "id:owl-1|kept");
        bundleOf(...names.map((name): [string, string] => [`${name}.bloompub`, `id:owl-1|${name}`]));
        expect(await opener.importFile("content://chat/1")).toEqual({ outcome: "bundleAdded" });
        expect(fake.booksFolder()).toEqual(Object.keys(expected).map((name) => `${name}.bloompub`));
        for (const [name, content] of Object.entries(expected))
            expect(fake.text(`${name}.bloompub`)).toBe(`id:owl-1|${content}`);
        expect(fake.leftovers()).toEqual([]);
    });

    test("that holds two books whose names differ only by a browser's number keeps both when their ids differ", async () => {
        bundleOf(["Owl (1).bloompub", "id:owl-1"], ["Owl.bloompub", "id:owl-2"]);
        await opener.importFile("content://chat/1");
        expect(fake.booksFolder()).toEqual(["Owl (1).bloompub", "Owl.bloompub"]);
    });

    test("that holds two editions of a book, named apart in brackets, keeps both", async () => {
        bundleOf(["Owl (French).bloompub", "id:owl-1|French"], ["Owl (Spanish).bloompub", "id:owl-1|Spanish"]);
        await opener.importFile("content://chat/1");
        expect(fake.booksFolder()).toEqual(["Owl (French).bloompub", "Owl (Spanish).bloompub"]);
        expect(fake.text("Owl (French).bloompub")).toBe("id:owl-1|French");
    });

    test("adds its books as one change to the collection", async () => {
        const addedWithin: number[] = [];
        fake.device.asOneChange = async (task) => {
            const result = await task();
            addedWithin.push(fake.device.add.mock.calls.length);
            return result;
        };
        bundleOf(["Owl.bloompub", "id:owl"], ["Moon.bloompub", "id:moon"]);
        await opener.importFile("content://chat/1");
        expect(addedWithin).toEqual([2]);
        expect(fake.device.add).toHaveBeenCalledTimes(2);
    });

    test("whose book repeats a kept book whose id cannot be read keeps both, and does not rename the bundle's book -BAD", async () => {
        fake.keep("Owl.bloompub", "id:owl-1");
        fake.device.bookIdOf.mockRejectedValue(new Error("meta.json is not JSON"));
        fake.device.unpackBundle = async (_bundle, folder, onWhole) => {
            fake.files.set(`${folder}/${encodeURIComponent("Owl (1).bloompub")}`, bytes("id:owl-1"));
            await onWhole("Owl (1).bloompub");
            return ["Owl (1).bloompub"];
        };
        fake.send("content://chat/3", "Shared.bloombundle", gnuBundle);
        expect(await opener.importFile("content://chat/3")).toEqual({ outcome: "bundleAdded" });
        expect(fake.booksFolder()).toEqual(["Owl (1).bloompub", "Owl.bloompub"]);
    });

    test("adds its other books, and renames a book or shelf that cannot be read with -BAD, as in the existing Bloom Reader", async () => {
        fake.device.checkShelf.mockRejectedValue(new Error("unreadable"));
        fake.device.checkBook.mockImplementation(async (path: string) => {
            if (path.endsWith("/Big.bloompub")) throw new Error("unreadable");
            return undefined;
        });
        fake.send("content://chat/3", "Shared.bloombundle", gnuBundle);
        expect(await opener.importFile("content://chat/3")).toEqual({
            outcome: "bundleAdded",
            renamed: ["animals.bloomshelf-BAD", "Big.bloompub-BAD"],
        });
        expect(fake.booksFolder()).toEqual(
            [`${LONG_BOOK}.bloompub`, "Big.bloompub-BAD", "First Book.bloompub", "animals.bloomshelf-BAD"].sort()
        );
        expect(fake.device.add).toHaveBeenCalledTimes(2);
        expect(fake.leftovers()).toEqual([]);
    });

    test("whose check of a book runs out of space keeps the books checked before, renames none -BAD, and says the device is full", async () => {
        fake.device.checkBook.mockImplementation(async (path: string) => {
            if (path.endsWith("/Big.bloompub")) throw noSpace();
            return undefined;
        });
        fake.send("content://chat/3", "Shared.bloombundle", gnuBundle);
        expect(await opener.importFile("content://chat/3")).toEqual({
            outcome: "failed",
            fileName: "Shared.bloombundle",
            problem: "noSpace",
        });
        expect(fake.booksFolder()).toContain("First Book.bloompub");
        expect(fake.booksFolder().filter((name) => name.startsWith("Big") || name.endsWith("-BAD"))).toEqual([]);
        expect(fake.leftovers()).toEqual([]);
    });

    test("that fails while adding a book still names the items renamed -BAD before the failure", async () => {
        fake.device.checkShelf.mockRejectedValue(new Error("unreadable"));
        // The device fills up as the last book, after the shelf, is added.
        const add = fake.device.add.getMockImplementation()!;
        fake.device.add.mockImplementation(async (path: string) => {
            if (path.endsWith("/Big.bloompub")) throw noSpace();
            return add(path);
        });
        fake.send("content://chat/3", "Shared.bloombundle", gnuBundle);
        expect(await opener.importFile("content://chat/3")).toEqual({
            outcome: "failed",
            fileName: "Shared.bloombundle",
            problem: "noSpace",
            renamed: ["animals.bloomshelf-BAD"],
        });
        expect(fake.leftovers()).toEqual([]);
    });

    test("that fails partway keeps the books unpacked before it failed, as in the existing Bloom Reader, each checked and added before the next is unpacked", async () => {
        const unpacked = () => [...fake.files.keys()].filter((path) => path.startsWith("file:///cache/") && !path.endsWith(".bloombundle"));
        fake.device.checkBook.mockImplementation(async (path: string) => {
            // Only the book being checked is in the import's folder.
            expect(unpacked()).toEqual([path]);
            return undefined;
        });
        fake.send("content://chat/3", "Shared.bloombundle", gnuBundle.subarray(0, gnuBundle.length - 200000));
        expect(await opener.importFile("content://chat/3")).toEqual({
            outcome: "failed",
            fileName: "Shared.bloombundle",
            problem: "unreadableBundle",
        });
        expect(fake.booksFolder()).toEqual([`${LONG_BOOK}.bloompub`, "First Book.bloompub", "animals.bloomshelf"].sort());
        expect(fake.leftovers()).toEqual([]);
    });

    test("that is not a tar archive, or holds no books, is refused", async () => {
        fake.send("content://chat/4", "Broken.bloombundle", "not a tar archive at all");
        fake.send("content://chat/5", "Empty.bloombundle", new Uint8Array(1024));
        for (const uri of ["content://chat/4", "content://chat/5"]) {
            expect(await opener.importFile(uri)).toMatchObject({
                outcome: "failed",
                problem: "unreadableBundle",
            });
        }
        expect(fake.booksFolder()).toEqual([]);
        expect(fake.leftovers()).toEqual([]);
    });

    test("whose book cut off repeats an earlier book's name keeps the earlier book, which was added before", async () => {
        fake.device.unpackBundle = async (_bundle, folder, onWhole) => {
            fake.files.set(`${folder}/A.bloompub`, bytes("first a"));
            await onWhole("A.bloompub");
            fake.files.set(`${folder}/B.bloompub`, bytes("b"));
            await onWhole("B.bloompub");
            // The second A is cut off, and unpackBundle removes what it wrote of it.
            throw new Error("The bundle ends in the middle of an entry.");
        };
        fake.send("content://chat/3", "Shared.bloombundle", gnuBundle);
        expect(await opener.importFile("content://chat/3")).toMatchObject({ outcome: "failed", problem: "unreadableBundle" });
        expect(fake.booksFolder()).toEqual(["A.bloompub", "B.bloompub"]);
        expect(fake.text("A.bloompub")).toBe("first a");
        expect(fake.leftovers()).toEqual([]);
    });

    test("that does not fit on the device says so", async () => {
        fake.device.unpackBundle = async () => {
            throw noSpace();
        };
        fake.send("content://chat/3", "Shared.bloombundle", gnuBundle);
        expect(await opener.importFile("content://chat/3")).toMatchObject({ problem: "noSpace" });
        expect(fake.leftovers()).toEqual([]);
    });
});

describe("the file picker", () => {
    test("adds the file that the user picks", async () => {
        fake.send("content://picked/1", "The Moon.bloompub", "a book");
        fake.device.pickFile.mockResolvedValue("content://picked/1");
        expect(await opener.pickAndImport()).toMatchObject({ outcome: "added" });
        expect(fake.booksFolder()).toEqual(["The Moon.bloompub"]);
    });

    test("does nothing when the user picks no file", async () => {
        fake.device.pickFile.mockResolvedValue(undefined);
        expect(await opener.pickAndImport()).toEqual({ outcome: "none" });
        expect(fake.leftovers()).toEqual([]);
    });
});
