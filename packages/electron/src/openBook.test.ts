import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { createSchemeHandler, type ServedFolders } from "./appScheme";
import { createOpenBook, type OpenBook } from "./openBook";
import { newTestFolder, zipOf } from "./testBooks";

let folder: string;
let openBook: OpenBook;
beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    folder = newTestFolder();
    openBook = createOpenBook();
});
afterEach(async () => {
    vi.restoreAllMocks();
    await openBook.close();
    fs.rmSync(folder, { recursive: true });
});

/** Has books open by their own names, by which Windows lets no file replace them until their zips are closed. */
const openByOwnName = () => vi.spyOn(fs.promises, "link").mockRejectedValue(new Error("EXDEV"));
const openFolder = () => path.join(folder, "open");
/** Opens a book of these files, or of these bytes, as the opening "1". */
function open(book: Record<string, string | Buffer> | Buffer): Promise<string[]> {
    const file = path.join(folder, "Book.bloompub");
    fs.writeFileSync(file, Buffer.isBuffer(book) ? book : zipOf(book));
    return openBook.open(pathToFileURL(file).href, pathToFileURL(path.join(openFolder(), "1")).href);
}
/** What a page gets that asks for a file of the book by a name, or the status when it gets none. */
async function served(name: string, headers: Record<string, string> = {}): Promise<string | number> {
    const url = `bloomreader://book/1/${name.split("/").map(encodeURIComponent).join("/")}`;
    const handle = createSchemeHandler({ openBooks: openFolder() } as ServedFolders, openBook);
    const response = await handle(new Request(url, { headers }));
    return response.ok ? response.text() : response.status;
}
const filesOnDisk = () =>
    fs
        .readdirSync(openFolder(), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => entry.name)
        .sort();

test("a book opens without extracting anything, and gives the names of all its files", async () => {
    expect(await open({ "Book.htm": "page", "audio/a.mp3": "sound", "activities/quiz/index.html": "quiz" })).toEqual([
        "Book.htm",
        "audio/a.mp3",
        "activities/quiz/index.html",
    ]);
    expect(filesOnDisk()).toEqual([]);
    expect(await served("activities/quiz/index.html")).toBe("quiz");
    expect(filesOnDisk()).toEqual(["index.html"]);
});

test("a page finds each file by the name that it uses, though Windows forbids it", async () => {
    const files = { "picture?.png": "one", "picture_.png": "two", "audio/a:b.mp3": "sound", "audio/a%3Ab.mp3": "other", "con.css": "style", "100%.png": "all" };
    await open(files);
    for (const [name, content] of Object.entries(files)) expect(await served(name)).toBe(content);
});

test("files whose names differ in a dot or space at the end stay apart, and are found by those names", async () => {
    const files = { "a/x.txt": "1", "a./x.txt": "2", "a /x.txt": "3", "b": "4", "b.": "5" };
    await open(files);
    for (const [name, content] of Object.entries(files)) expect(await served(name)).toBe(content);
});

// Only where names that differ in capitals name one file.
test.runIf(process.platform === "win32")("a page finds a file whatever the case of the name that it uses", async () => {
    await open({ "Images/Moon.PNG": "picture" });
    expect(await served("images/moon.png")).toBe("picture");
});

test("requests for one file at the same time, as a video sends, extract it once, and each gets its part", async () => {
    await open({ "video.mp4": "0123456789".repeat(100_000) });
    const rename = vi.spyOn(fs.promises, "rename");
    const ranges = ["bytes=0-9", "bytes=500000-500004", "bytes=-3"];
    const parts = await Promise.all(ranges.map((Range) => served("video.mp4", { Range })));
    expect(parts).toEqual(["0123456789", "01234", "789"]);
    expect(await served("video.mp4", { Range: "bytes=1-2" })).toBe("12");
    expect(rename).toHaveBeenCalledOnce();
});

test("a file that the book does not have, or that is damaged, is not found, and leaves nothing behind", async () => {
    const bytes = zipOf({ "good.txt": "hello", "sum.txt": "hello", "data.txt": "0123456789".repeat(1000) });
    // The checksum of the second file, in the zip's directory, and the start of the third one's compressed bytes.
    const directory = bytes.indexOf("PK\x01\x02", 0, "latin1");
    bytes.writeUInt32LE(1, bytes.indexOf("PK\x01\x02", directory + 4, "latin1") + 16);
    bytes.fill(0xff, bytes.indexOf("data.txt") + "data.txt".length, bytes.indexOf("data.txt") + "data.txt".length + 8);
    await open(bytes);
    expect(await Promise.all(["none.txt", "sum.txt", "data.txt"].map((name) => served(name)))).toEqual([404, 404, 404]);
    expect(await served("good.txt")).toBe("hello");
    expect(filesOnDisk()).toEqual(["good.txt"]);
    // A zip with a file that could not be read to its end still closes.
    await openBook.close();
});

test("a file that could not be written is extracted when it is next asked for", async () => {
    await open({ "a.txt": "hello" });
    vi.spyOn(fs.promises, "rename").mockRejectedValueOnce(new Error("ENOSPC"));
    expect(await served("a.txt")).toBe(404);
    expect(await served("a.txt")).toBe("hello");
});

test("closing waits for the files being extracted, and lets another file take the book's place", async () => {
    openByOwnName();
    await open({ "a.txt": "x".repeat(1_000_000), "b.txt": "b" });
    const asked = served("a.txt");
    await openBook.close();
    expect(await asked).toHaveLength(1_000_000);
    expect(await served("b.txt")).toBe(404);
    fs.writeFileSync(path.join(folder, "New.bloompub"), "new");
    fs.renameSync(path.join(folder, "New.bloompub"), path.join(folder, "Book.bloompub"));
});

test("a book on another disk, which cannot have a second name on the app's, opens without being copied", async () => {
    openByOwnName();
    await open({ "a.txt": "a", "b.txt": "b" });
    expect(await served("a.txt")).toBe("a");
    expect(filesOnDisk()).toEqual(["a.txt"]);
});

test("a book opens also when its second name cannot be deleted", async () => {
    vi.spyOn(fs.promises, "rm").mockRejectedValueOnce(new Error("EBUSY"));
    await open({ "a.txt": "a" });
    expect(await served("a.txt")).toBe("a");
});

test("the open book's file can be replaced", async () => {
    await open({ "a.txt": "old" });
    const bookPath = path.join(folder, "Book.bloompub");
    fs.writeFileSync(path.join(folder, "New.bloompub"), "new");
    fs.renameSync(path.join(folder, "New.bloompub"), bookPath);
    expect(fs.readFileSync(bookPath, "utf8")).toBe("new");
    expect(await served("a.txt")).toBe("old");
});

test("a zip with a name that leads out of its folder does not open, and stays closed", async () => {
    openByOwnName();
    await expect(open({ "../escaped.txt": "x" })).rejects.toThrow();
    expect(await served("../escaped.txt")).toBe(404);
    expect(fs.readdirSync(folder).sort()).toEqual(["Book.bloompub", "open"]);
    fs.writeFileSync(path.join(folder, "New.bloompub"), "new");
    fs.renameSync(path.join(folder, "New.bloompub"), path.join(folder, "Book.bloompub"));
});
