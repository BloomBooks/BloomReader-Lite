import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { fileFor, type ServedFolders } from "./appScheme";
import { fileNamed, readBook, unzipBook, unzippedPath, windowsFileName } from "./bookFiles";
import { newTestFolder, zipOf } from "./testBooks";

let folder: string;
beforeEach(() => (folder = newTestFolder()));
afterEach(() => fs.rmSync(folder, { recursive: true }));

const urlOf = (name: string) => pathToFileURL(path.join(folder, name)).href;
function write(name: string, content: string | Buffer): string {
    fs.writeFileSync(path.join(folder, name), content);
    return urlOf(name);
}
const files = {
    "meta.json": `{"title":"ကကြီး"}`,
    "Book.htm": "<html></html>",
    "audio/a.mp3": "sound",
    "activities/quiz/index.html": "quiz",
};

test("a book with a name that a URL must encode is read without unpacking it", async () => {
    const book = write("100% # ကကြီး é.bloompub", zipOf(files));
    await readBook(book, async (entries) => {
        // The files at the top and in the audio folder, as on Android.
        expect(entries.names).toEqual(["meta.json", "Book.htm", "audio/a.mp3"]);
        expect(await entries.text("meta.json")).toBe(files["meta.json"]);
        expect(await entries.text("none.json")).toBeUndefined();
        await entries.save("audio/a.mp3", urlOf("saved.mp3"));
        await entries.check();
    });
    expect(fs.readFileSync(path.join(folder, "saved.mp3"), "utf8")).toBe("sound");
    // The book's file is closed, so that it can be replaced or deleted.
    fs.rmSync(fileURLToPath(book));
});

test("a book with a damaged file does not pass its check", async () => {
    const bytes = zipOf({ "a.txt": "hello" });
    // The checksum of the file, in the zip's directory.
    const directory = bytes.indexOf("PK\x01\x02", 0, "latin1");
    bytes.writeUInt32LE(1, directory + 16);
    const book = write("Damaged.bloompub", bytes);
    await expect(readBook(book, (entries) => entries.check())).rejects.toThrow("a.txt is damaged");
});

test("a book is unzipped with its folders", async () => {
    await unzipBook(write("Book.bloompub", zipOf(files)), urlOf("open/1"));
    const unzipped = (name: string) => fs.readFileSync(path.join(folder, "open", "1", name), "utf8");
    for (const [name, content] of Object.entries(files)) expect(unzipped(name)).toBe(content);
});

test("a book finds each file by the name that its pages use, though Windows forbids it", async () => {
    const pictures = { "picture?.png": "one", "picture_.png": "two", "audio/a:b.mp3": "sound", "audio/a%3Ab.mp3": "other", "con.css": "style", "100%.png": "all" };
    await unzipBook(write("Book.bloompub", zipOf(pictures)), urlOf("open/1"));
    const folders = { openBooks: path.join(folder, "open") } as ServedFolders;
    for (const [name, content] of Object.entries(pictures)) {
        const url = new URL(`bloomreader://book/1/${name.split("/").map(encodeURIComponent).join("/")}`);
        expect(fs.readFileSync(fileFor(url, folders)!, "utf8")).toBe(content);
    }
});

test("a zip that would write outside its folder is refused", async () => {
    const book = write("Bad.bloompub", zipOf({ "../escaped.txt": "x" }));
    await expect(unzipBook(book, urlOf("open"))).rejects.toThrow();
    expect(fs.existsSync(path.join(folder, "escaped.txt"))).toBe(false);
});

test("a name that Windows forbids changes, always in the same way, and to no other book's name", () => {
    const code = "[0-9a-f]{8}";
    expect(windowsFileName("Console _1_.bloompub")).toBe("Console _1_.bloompub");
    expect(windowsFileName("CON.bloompub")).toMatch(new RegExp(`^_CON ${code}\\.bloompub$`));
    expect(windowsFileName("nul")).toMatch(new RegExp(`^_nul ${code}$`));
    const changed = windowsFileName(`What? "A/B": <1|2>*.bloompub`);
    expect(changed).toMatch(new RegExp(`^What_ _A_B__ _1_2__ ${code}\\.bloompub$`));
    expect(windowsFileName(`What? "A/B": <1|2>*.bloompub`)).toBe(changed);
    expect(windowsFileName(changed)).toBe(changed);
    expect(windowsFileName("What?.bloompub")).not.toBe(windowsFileName("What*.bloompub"));
});

// Windows drops dots and spaces from a name's end, and opens a device for each of the others.
test.each(["Owl.", "Owl ", "Owl. .", "CONIN$", "conout$.txt", "COM¹", "lpt².txt", "CON .txt"])(
    "the name %j, which Windows would take as another, is changed to one that it keeps",
    (name) => {
        const changed = windowsFileName(name);
        expect(changed).toMatch(/ [0-9a-f]{8}(\.txt)?$/);
        expect(windowsFileName(changed)).toBe(changed);
        write(changed, name);
        expect(fs.readdirSync(folder)).toEqual([changed]);
    }
);

test("the files of a book whose names differ in a dot or space at the end stay apart, and are found by those names", async () => {
    const files = { "a/x.txt": "1", "a./x.txt": "2", "a /x.txt": "3", "b": "4", "b.": "5" };
    await unzipBook(write("Book.bloompub", zipOf(files)), urlOf("open"));
    const unzipped = (name: string) => fs.readFileSync(path.join(folder, "open", unzippedPath(name)), "utf8");
    expect(Object.keys(files).map(unzipped)).toEqual(Object.values(files));
    // The scheme refuses a path that leads out of the folder, so it must see one.
    expect(unzippedPath("../a/./b")).toBe("../a/./b");
});

test("a long run of dots, which a book can ask for, does not hold up the app", () => {
    const start = performance.now();
    unzippedPath(".".repeat(200_000) + "x");
    // A time that grows with the square of the length is many seconds here.
    expect(performance.now() - start).toBeLessThan(1000);
});

test.each(["a", "😀"])("a long name of %s that has to change still fits, without half a letter", (letter) => {
    const long = (end: string) => `a?${letter.repeat(242 / letter.length)}${end}.bloompub`;
    const names = [long("1"), long("2")].map(windowsFileName);
    expect(names[0]).not.toBe(names[1]);
    for (const name of names) {
        expect(name.length).toBeLessThanOrEqual(255);
        expect(encodeURIComponent(name)).toMatch(/\.bloompub$/);
    }
});

// Only where names that differ in capitals name one file.
test.runIf(process.platform === "win32")("a file that is there keeps its spelling, whatever the case of the name asked for", () => {
    write("The Moon.bloompub", "");
    const books = pathToFileURL(folder).href;
    expect(fileNamed(books, "the MOON.bloompub")).toBe(`${books}/The%20Moon.bloompub`);
    expect(fileNamed(books, "Sun?.bloompub")).toBe(`${books}/${encodeURIComponent(windowsFileName("Sun?.bloompub"))}`);
});
