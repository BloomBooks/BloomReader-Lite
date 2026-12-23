import type { BookEntries } from "bloom-reader-shared/backend/bookStorage";
import { savedFileName } from "bloom-reader-shared/books/openedFiles";
import { fileIn } from "bloom-reader-shared/util/Path";
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { crc32 } from "node:zlib";
import yauzl, { type Entry, type ZipFile } from "yauzl";

// The shared flows name each file by a percent-encoded file:// URL. The functions here take and give such URLs, unless a
// name says "path".

function allowedName(name: string, inPlaceOf: (forbidden: string) => string): string {
    // eslint-disable-next-line no-control-regex -- Windows forbids these characters.
    const allowed = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, inPlaceOf);
    return /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(allowed) ? `_${allowed}` : allowed;
}

/**
 * A name that Windows can give a file. A download's URL and a bundle made on a phone may use characters that Windows
 * forbids, and a ":" would even write to a hidden stream of another file. Windows also keeps some names, such as "CON",
 * for its devices, whatever the extension. A name that has to change also gets a code made from the name as it was, so
 * that "What?" does not take the place of another book, "What_".
 */
export function windowsFileName(name: string): string {
    const allowed = allowedName(name, () => "_");
    return allowed === name ? name : withCode(allowed, name);
}

/** The longest name that Windows gives a file, in UTF-16 units. */
const LONGEST_NAME = 255;

/** The file name with a code after it that is always the same for the same `original` name. A long name is cut to fit. */
function withCode(fileName: string, original: string): string {
    const { name, ext } = path.parse(fileName);
    const end = ` ${crc32(original).toString(16).padStart(8, "0")}${ext}`;
    // Without half of a character that takes two units.
    return name.slice(0, LONGEST_NAME - end.length).replace(/[\ud800-\udbff]$/, "") + end;
}

/**
 * Gives each item of one bundle the name to save it under. On a phone, a bundle can hold two books whose names differ only
 * in case, which are one name on Windows. The later one then gets a code after its name, so that the import keeps both.
 */
export function createBundleNames(): (name: string, use: "save" | "find") => string {
    const owners = new Map<string, string>();
    return (name, use) => {
        const saveAs = savedFileName(name);
        const allowed = windowsFileName(saveAs);
        const owner = owners.get(allowed.toLowerCase()) ?? saveAs;
        // Only an item that is saved takes a name. The import also looks for books that the bundle may not hold.
        if (use === "save") owners.set(allowed.toLowerCase(), owner);
        return owner === saveAs ? allowed : withCode(allowed, saveAs);
    };
}

/**
 * Where a file of a book is in the book's folder. The book's pages ask for the file by its own name, so the scheme finds
 * it with this function too. A character that Windows forbids is written as in a URL, so that two files stay two.
 */
export function unzippedPath(nameInBook: string): string {
    const encoded = (c: string) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`;
    return nameInBook
        .split("/")
        .map((part) => allowedName(part, encoded))
        .join("/");
}

/**
 * The URL in a folder for a file of this name. Windows takes names that differ only in case as the same, so a file that
 * is there keeps its own spelling, which the collection knows it by.
 */
export function fileNamed(folder: string, name: string): string {
    const wanted = windowsFileName(name);
    const existing = fileNames(folder).find((file) => file.toLowerCase() === wanted.toLowerCase());
    return fileIn(folder, existing ?? wanted);
}

/** The names of the files in a folder, none when there is no folder. */
export function fileNames(folder: string): string[] {
    if (!fs.existsSync(fileURLToPath(folder))) return [];
    return fs
        .readdirSync(fileURLToPath(folder), { withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => entry.name);
}

/** When a file last changed, in milliseconds since 1970, or undefined when there is none. */
export function modifiedAt(file: string): number | undefined {
    return fs.statSync(fileURLToPath(file), { throwIfNoEntry: false })?.mtimeMs;
}

/** Deletes a file or folder. One that another program holds open stays, and is only warned about. */
export function remove(file: string): void {
    try {
        fs.rmSync(fileURLToPath(file), { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
    } catch (e) {
        console.warn(`Could not delete ${file}.`, e);
    }
}

export function ensureFolder(folder: string): void {
    fs.mkdirSync(fileURLToPath(folder), { recursive: true });
}

/** Makes a new, empty folder in a folder. */
export function newFolderIn(folder: string): string {
    ensureFolder(folder);
    return pathToFileURL(fs.mkdtempSync(fileURLToPath(folder) + path.sep)).href;
}

/** Calls `work` with a zip and the files in it by name, and closes the zip. */
async function withZip<T>(file: string, work: (zip: ZipFile, entries: Map<string, Entry>) => Promise<T>): Promise<T> {
    const zip = await yauzl.openPromise(fileURLToPath(file), { autoClose: false });
    try {
        const entries = new Map<string, Entry>();
        // yauzl refuses a name that leads out of the zip, and gives "/" for a "\".
        for await (const entry of zip.eachEntry()) if (!entry.fileName.endsWith("/")) entries.set(entry.fileName, entry);
        return await work(zip, entries);
    } finally {
        zip.close();
    }
}

/** Reads a file of a zip to its end, and throws when it is damaged, which yauzl does not check. */
async function* checkedBytes(zip: ZipFile, entry: Entry): AsyncGenerator<Buffer> {
    let crc = 0;
    for await (const chunk of await zip.openReadStreamPromise(entry)) {
        crc = crc32(chunk, crc);
        yield chunk;
    }
    if (crc !== entry.crc32) throw new Error(`${entry.fileName} is damaged.`);
}

/** Calls `read` with the files in a book, which it reads from the book's zip without unpacking it. */
export function readBook<T>(book: string, read: (entries: BookEntries) => Promise<T>): Promise<T> {
    return withZip(book, (zip, entries) =>
        read({
            names: [...entries.keys()].filter((name) => /^(audio\/)?[^/]+$/.test(name)),
            text: async (name) => {
                const entry = entries.get(name);
                return entry && Buffer.concat(await Array.fromAsync(checkedBytes(zip, entry))).toString("utf8");
            },
            save: async (name, toFile) => {
                const entry = entries.get(name);
                if (!entry) throw new Error(`The book has no ${name}.`);
                await pipeline(checkedBytes(zip, entry), fs.createWriteStream(fileURLToPath(toFile)));
            },
            check: async () => {
                for (const entry of entries.values()) for await (const _ of checkedBytes(zip, entry));
            },
        })
    );
}

/** Unzips a book into a folder. */
export function unzipBook(book: string, folder: string): Promise<void> {
    const folderPath = fileURLToPath(folder);
    return withZip(book, async (zip, entries) => {
        for (const [name, entry] of entries) {
            const toPath = path.join(folderPath, unzippedPath(name));
            await fs.promises.mkdir(path.dirname(toPath), { recursive: true });
            await pipeline(checkedBytes(zip, entry), fs.createWriteStream(toPath));
        }
    });
}
