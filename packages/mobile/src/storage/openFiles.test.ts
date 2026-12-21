import { unpackBundle } from "@shared/books/bundle";
import type { BookOrShelf } from "@shared/models/BookOrShelf";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

// The opener's own device uses these. The tests give it a fake device instead.
vi.mock("expo-file-system", () => ({ File: class {}, FileMode: {} }));
vi.mock("../constants/Locations", () => ({ Locations: {} }));
vi.mock("../models/BookCollection", () => ({}));
vi.mock("../util/FileUtil", () => ({ safeUnlink: () => {} }));
vi.mock("../util/fileDisplayName", () => ({ fileDisplayName: () => "" }));
vi.mock("./BookStorage", () => ({ checkBookFile: () => {}, checkShelfFile: () => {} }));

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

/** A device whose files are in memory. Any file whose content is "bad" fails its check. */
function fakeDevice() {
    // The files that other apps offer, by URI, with their names.
    const sent = new Map<string, { name: string; content: Uint8Array }>();
    // The device's own files, by path, and its folders.
    const files = new Map<string, Uint8Array>();
    const folders = new Set<string>();
    let folderCount = 0;
    const check = async (path: string) => {
        if (new TextDecoder().decode(files.get(path)) === "bad") throw new Error("unreadable");
    };
    const d = {
        nameOf: (uri: string) => sent.get(uri)?.name ?? "",
        pickFile: vi.fn<ImportDevice["pickFile"]>(),
        newFolder: () => {
            const folder = `file:///cache/import/${++folderCount}`;
            folders.add(folder);
            return folder;
        },
        copy: async (uri: string, toPath: string) => {
            const file = sent.get(uri);
            if (!file) throw new Error("The other app took the file back.");
            files.set(toPath, file.content);
        },
        unpackBundle: (bundlePath: string, folder: string) => {
            const bundle = files.get(bundlePath)!;
            let offset = 0;
            return unpackBundle(
                async (length) => bundle.subarray(offset, (offset += length)),
                (name) => {
                    const chunks: Uint8Array[] = [];
                    return {
                        write: async (chunk) => {
                            chunks.push(chunk);
                        },
                        close: () => {
                            files.set(`${folder}/${encodeURIComponent(name)}`, Buffer.concat(chunks));
                        },
                    };
                }
            );
        },
        checkBook: vi.fn(check),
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
    const send = (uri: string, name: string, content: Uint8Array | string) =>
        sent.set(uri, { name, content: typeof content === "string" ? bytes(content) : content });
    return { device: d, files, send, booksFolder, leftovers };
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
        opener.receive("content://chat/1");
        const result = await opener.importReceived();
        expect(result).toMatchObject({ outcome: "added", item: { title: `${BOOKS}/${saved}` } });
        expect(fake.device.checkBook).toHaveBeenCalledOnce();
        expect(fake.booksFolder()).toEqual([saved]);
        expect(fake.leftovers()).toEqual([]);
    });

    test.each(["animals.bloomshelf", "animals.bloomshelf.enc"])(
        "%s is added as a shelf",
        async (name) => {
            fake.send("content://files/2", name, "{}");
            opener.receive("content://files/2");
            expect(await opener.importReceived()).toMatchObject({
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
        opener.receive("content://chat/1");
        await opener.importReceived();
        expect(new TextDecoder().decode(fake.files.get(`${BOOKS}/The%20Moon.bloompub`))).toBe("new");
    });

    test("is added once, for the first request after it arrives", async () => {
        fake.send("content://chat/1", "The Moon.bloompub", "a book");
        opener.receive("content://chat/1");
        await opener.importReceived();
        expect(await opener.importReceived()).toEqual({ outcome: "none" });
        expect(fake.device.add).toHaveBeenCalledOnce();
    });

    test("that started the app is added even when the book list asks before its URI arrives", async () => {
        fake.send("content://chat/1", "The Moon.bloompub", "a book");
        let arrive!: (uri: string) => void;
        opener.receive(new Promise<string>((resolve) => (arrive = resolve)));
        const result = opener.importReceived();
        arrive("content://chat/1");
        expect(await result).toMatchObject({ outcome: "added" });
    });

    test("gives nothing when no file has arrived", async () => {
        expect(await opener.importReceived()).toEqual({ outcome: "none" });
    });

    test("that is not a Bloom Reader file is refused by its name, without being copied", async () => {
        fake.send("content://chat/1", "photo.jpg", "a book");
        opener.receive("content://chat/1");
        expect(await opener.importReceived()).toEqual({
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
        opener.receive("content://chat/1");
        expect(await opener.importReceived()).toEqual({
            outcome: "failed",
            fileName: "The Moon.bloompub",
            problem: "unreadableBook",
        });
        expect(fake.leftovers()).toEqual([]);
        expect(new TextDecoder().decode(fake.files.get(`${BOOKS}/The%20Moon.bloompub`))).toBe("old");
        expect(fake.device.add).not.toHaveBeenCalled();
    });

    test("that cannot be copied is refused as unreadable", async () => {
        opener.receive("content://gone/1");
        fake.device.nameOf = () => "The Moon.bloompub";
        expect(await opener.importReceived()).toMatchObject({ problem: "unreadableBook" });
        expect(fake.leftovers()).toEqual([]);
    });
});

describe("a bundle", () => {
    test("adds every book and shelf in it, a .bloomd as a .bloompub, and nothing else", async () => {
        fake.send("content://chat/3", "Shared.bloombundle", gnuBundle);
        opener.receive("content://chat/3");
        expect(await opener.importReceived()).toEqual({ outcome: "bundleAdded" });
        expect(fake.booksFolder()).toEqual(
            [`${LONG_BOOK}.bloompub`, "Big.bloompub", "First Book.bloompub", "animals.bloomshelf"].sort()
        );
        expect(fake.device.add).toHaveBeenCalledTimes(4);
        expect(fake.files.get(`${BOOKS}/Big.bloompub`)!.length).toBe(300000);
        expect(fake.leftovers()).toEqual([]);
    });

    test("with a book that cannot be read adds none of its books", async () => {
        fake.device.checkShelf.mockRejectedValue(new Error("unreadable"));
        fake.send("content://chat/3", "Shared.bloombundle", gnuBundle);
        opener.receive("content://chat/3");
        expect(await opener.importReceived()).toEqual({
            outcome: "failed",
            fileName: "Shared.bloombundle",
            problem: "unreadableBundle",
        });
        expect(fake.booksFolder()).toEqual([]);
        expect(fake.leftovers()).toEqual([]);
    });

    test("that is not a tar archive, or holds no books, is refused", async () => {
        fake.send("content://chat/4", "Broken.bloombundle", "not a tar archive at all");
        fake.send("content://chat/5", "Empty.bloombundle", new Uint8Array(1024));
        for (const uri of ["content://chat/4", "content://chat/5"]) {
            opener.receive(uri);
            expect(await opener.importReceived()).toMatchObject({
                outcome: "failed",
                problem: "unreadableBundle",
            });
        }
        expect(fake.booksFolder()).toEqual([]);
        expect(fake.leftovers()).toEqual([]);
    });

    test("that does not fit on the device says so", async () => {
        fake.device.unpackBundle = async () => {
            throw new Error("write failed: ENOSPC (No space left on device)");
        };
        fake.send("content://chat/3", "Shared.bloombundle", gnuBundle);
        opener.receive("content://chat/3");
        expect(await opener.importReceived()).toMatchObject({ problem: "noSpace" });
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
