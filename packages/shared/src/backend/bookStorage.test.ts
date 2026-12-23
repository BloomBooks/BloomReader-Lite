import { describe, expect, test } from "vite-plus/test";
import { createBookStorage, thumbnailName } from "./bookStorage";

const SD_BOOK =
    "content://com.android.externalstorage.documents/tree/1DE5-2C02%3ABloomExternal/document/1DE5-2C02%3ABloomExternal%2FBirds%2FThe%20Owl.bloompub";

test.each([
    ["on an SD card", (name: string) => SD_BOOK.replace("The%20Owl", encodeURIComponent(name))],
    ["in the books folder", (name: string) => `file:///data/user/0/org.sil.bloom.reader/files/Books/${name}.bloompub`],
])("the thumbnail of a book %s has a short name of its own, without folders", (_where, book) => {
    const long = "গ্রামের ছোট ছেলেমেয়েদের জন্য রঙিন ছবিসহ বনের পশুপাখির গল্প";
    expect(thumbnailName(book(long))).toMatch(/^\w+$/);
    expect(new TextEncoder().encode(thumbnailName(book(long))).length).toBeLessThan(40);
    expect(thumbnailName(book("কাক"))).not.toBe(thumbnailName(book("বাঘ")));
});

describe("opening a book", () => {
    /** A device whose books are the names of their files. It keeps what is open, and what it did in order. */
    function fakeDevice(books: Record<string, string[]>) {
        const did: string[] = [];
        let open: string | undefined;
        const storage = createBookStorage({
            thumbsFolder: "/thumbs",
            openBookFolder: "/open",
            readBook: async () => {
                throw new Error("Opening a book reads nothing else.");
            },
            openBook: async (book, folder) => {
                expect(open).toBeUndefined();
                open = book;
                did.push(`open ${book}`);
                await Promise.resolve();
                if (!books[book]) throw new Error(`${book} is damaged.`);
                expect(folder).toMatch(/^\/open\/\d+$/);
                return books[book];
            },
            closeBook: async () => {
                await Promise.resolve();
                if (open) did.push(`close ${open}`);
                open = undefined;
            },
            readText: async () => "",
            modifiedAt: () => 1,
            ensureFolder: () => {},
            remove: (path) => void did.push(`remove ${path}`),
        });
        return { storage, did, opened: () => open };
    }
    const moon = ["meta.json", "activities/quiz.htm", "The Moon.htm", "audio/a.mp3"];

    test("finds its HTML file among the names at the top of its zip, and gives each opening a folder of its own", async () => {
        const { storage } = fakeDevice({ moon });
        const first = await storage.openBookForReading("moon");
        const second = await storage.openBookForReading("moon");
        expect([first.htmlFile, second.htmlFile]).toEqual(["The Moon.htm", "The Moon.htm"]);
        expect(first.folderName).not.toBe(second.folderName);
    });

    test("closes the book before, and deletes its files, first", async () => {
        const { storage, did } = fakeDevice({ moon, owl: ["Owl.htm"] });
        await storage.openBookForReading("moon");
        await storage.openBookForReading("owl");
        expect(did).toEqual(["remove /open", "open moon", "close moon", "remove /open", "open owl"]);
    });

    test("two books asked for at once open one after the other, each request gets its own book, and the last stays open", async () => {
        const { storage, opened } = fakeDevice({ moon, owl: ["Owl.htm"] });
        const books = await Promise.all([storage.openBookForReading("moon"), storage.openBookForReading("owl")]);
        expect(books.map((book) => book.htmlFile)).toEqual(["The Moon.htm", "Owl.htm"]);
        expect(opened()).toBe("owl");
    });

    test("a book that cannot be opened, or has no HTML file at its top, is closed and does not stop the next", async () => {
        const { storage, did, opened } = fakeDevice({ noHtml: ["meta.json", "activities/quiz.htm"], owl: ["Owl.htm"] });
        const [damaged, noHtml, owl] = ["damaged", "noHtml", "owl"].map(storage.openBookForReading);
        await expect(damaged).rejects.toThrow("damaged");
        await expect(noHtml).rejects.toThrow("no HTML file");
        await expect(owl).resolves.toMatchObject({ htmlFile: "Owl.htm" });
        expect(did).toEqual(expect.arrayContaining(["close damaged", "close noHtml"]));
        expect(opened()).toBe("owl");
    });

    test("closing the open book deletes its files", async () => {
        const { storage, did } = fakeDevice({ moon });
        await storage.openBookForReading("moon");
        did.length = 0;
        await storage.closeOpenBook();
        expect(did).toEqual(["close moon", "remove /open"]);
    });

    test("deleting books closes the open book first, and deletes its files", async () => {
        const { storage, did } = fakeDevice({ moon });
        await storage.openBookForReading("moon");
        did.length = 0;
        await storage.deleteBooksAndShelves([
            { filepath: "moon", title: "Moon", allTitles: {}, features: [], thumbPath: "/thumbs/1.png", modifiedAt: 1 },
        ]);
        expect(did).toEqual(["close moon", "remove /open", "remove moon", "remove /thumbs/1.png"]);
    });
});
