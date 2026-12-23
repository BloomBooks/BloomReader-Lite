import type { BookEntries } from "bloom-reader-shared/backend/bookStorage";
import { fileIn } from "bloom-reader-shared/util/Path";
import fs from "node:fs";
import { once } from "node:events";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { crc32 } from "node:zlib";
import yauzl, { type Entry, type ZipFile } from "yauzl";

// The shared flows name each file by a percent-encoded file:// URL. The functions here take and give such URLs, unless a
// name says "path".

/**
 * A name that Windows can give a file. A download's URL and a bundle made on a phone may use characters that Windows
 * forbids, and a ":" would even write to a hidden stream of another file. Windows drops dots and spaces from a name's
 * end, and keeps some names, such as "CON", for its devices, whatever the extension. A name that has to change also gets a code made from the name as it was, so
 * that "What?" does not take the place of another book, "What_".
 */
export function windowsFileName(name: string): string {
    // Counted without a regex, whose time would grow with the square of a long run of dots, which a book can ask for.
    let end = name.length;
    while (end > 0 && ". ".includes(name[end - 1])) end--;
    // eslint-disable-next-line no-control-regex -- Windows forbids these characters.
    let allowed = name.slice(0, end).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_") + "_".repeat(name.length - end);
    if (/^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[\d¹²³]) *(?:\.|$)/i.test(allowed)) allowed = `_${allowed}`;
    return allowed === name ? name : withCode(allowed, name);
}

/** The longest name that Windows gives a file, in UTF-16 units. */
const LONGEST_NAME = 255;

/**
 * The file name with a code after it that is always the same for the same `original` name, in any capitals. A long name
 * is cut to fit.
 */
function withCode(fileName: string, original: string): string {
    const { name, ext } = path.parse(fileName);
    const end = ` ${crc32(original.toLowerCase()).toString(16).padStart(8, "0")}${ext}`;
    // Without half of a character that takes two units.
    return name.slice(0, LONGEST_NAME - end.length).replace(/[\ud800-\udbff]$/, "") + end;
}

/**
 * Where a file of a book is in the book's folder. The book's pages ask for the file by its own name, so the scheme finds
 * it with this function too. It leaves a path that it gave as it is, because the book's first page is asked for by the
 * name that it has in the folder. It keeps "." and "..", so that the scheme can refuse a path that leads out of the folder.
 */
export function unzippedPath(nameInBook: string): string {
    return nameInBook
        .split("/")
        .map((name) => (name === "." || name === ".." ? name : windowsFileName(name)))
        .join("/");
}

/**
 * The URL in a folder for a file of this name. Windows takes names that differ only in case as the same, so they
 * name one book here, whose file keeps the spelling that it has, which the collection knows it by.
 */
export function fileNamed(folder: string, name: string): string {
    const file = fileIn(folder, windowsFileName(name));
    if (modifiedAt(file) === undefined) return file;
    return fileIn(folder, path.basename(fs.realpathSync.native(fileURLToPath(file))));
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

/** Opens a zip, and gives it with the files in it by name. closeZip closes it. */
export async function openZip(file: string): Promise<{ zip: ZipFile; entries: Map<string, Entry> }> {
    const zip = await yauzl.openPromise(fileURLToPath(file), { autoClose: false });
    try {
        const entries = new Map<string, Entry>();
        // yauzl refuses a name that leads out of the zip, and gives "/" for a "\".
        for await (const entry of zip.eachEntry()) if (!entry.fileName.endsWith("/")) entries.set(entry.fileName, entry);
        return { zip, entries };
    } catch (e) {
        await closeZip(zip);
        throw e;
    }
}

/** Closes a zip, and waits until Windows lets another file take its place. */
export async function closeZip(zip: ZipFile): Promise<void> {
    const closed = once(zip, "close");
    zip.close();
    await closed;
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

/** Saves a file of a zip at a path. Throws when it is damaged. */
export function saveEntry(zip: ZipFile, entry: Entry, toPath: string): Promise<void> {
    return pipeline(checkedBytes(zip, entry), fs.createWriteStream(toPath));
}

/** Calls `read` with the files in a book, which it reads from the book's zip without unpacking it. */
export async function readBook<T>(book: string, read: (entries: BookEntries) => Promise<T>): Promise<T> {
    const { zip, entries } = await openZip(book);
    try {
        return await read({
            names: [...entries.keys()].filter((name) => /^(audio\/)?[^/]+$/.test(name)),
            text: async (name) => {
                const entry = entries.get(name);
                return entry && Buffer.concat(await Array.fromAsync(checkedBytes(zip, entry))).toString("utf8");
            },
            save: async (name, toFile) => {
                const entry = entries.get(name);
                if (!entry) throw new Error(`The book has no ${name}.`);
                await saveEntry(zip, entry, fileURLToPath(toFile));
            },
            check: async () => {
                for (const entry of entries.values()) for await (const _ of checkedBytes(zip, entry));
            },
        });
    } finally {
        await closeZip(zip);
    }
}
