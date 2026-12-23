import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { fileNamed, readBook, unzippedPath, windowsFileName } from "./bookFiles";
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

test("a path in a book that leads out of its folder stays one, so that the scheme can refuse it", () => {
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
