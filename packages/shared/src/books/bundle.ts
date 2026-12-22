import { nameFromPath } from "../util/FileUtil";
import { openedFileKind, savedFileName } from "./openedFiles";

/**
 * Reads the next `length` bytes of a file, from where the last read ended. It gives fewer only at the end of the file.
 */
export type ReadBytes = (length: number) => Promise<Uint8Array>;

/** A file that an unpacked entry is written to. */
export type FileSink = {
    write(bytes: Uint8Array): Promise<void>;
    close(): void | Promise<void>;
    /** Deletes the file, once closed, when its entry could not be written whole. */
    remove(): void | Promise<void>;
};

const BLOCK = 512;
// How much of an entry is read at a time, so that a large book never has to fit in memory.
const CHUNK = 256 * 1024;
// The most that a GNU long name or a pax header may hold. They hold a name, and are read whole.
const MAX_NAME_ENTRY = 64 * 1024;

/**
 * Unpacks the books and shelves of a Bloom bundle, a tar archive such as the existing Bloom Reader makes and reads, and
 * gives the names of the files written, in the order of the archive. Each file is named by its entry's own name,
 * without any folder, so that no entry can reach outside the folder it is unpacked into. An entry that is not a book or
 * shelf file is skipped. A name that comes again is written again; `createFile` must replace the file. `onUnpacked`
 * hears the names of the whole files each time a file is whole, so that a caller keeps the files written before the
 * archive failed. The file being written when it failed is removed, and so is its name, when an earlier entry of the
 * same name was whole.
 *
 * It reads ustar headers, GNU long names, which the existing Bloom Reader writes, and pax paths. It throws when the
 * archive is not a tar archive or ends in the middle of an entry.
 */
export async function unpackBundle(
    read: ReadBytes,
    createFile: (name: string) => FileSink | Promise<FileSink>,
    onUnpacked?: (names: string[]) => void
): Promise<string[]> {
    const readExactly = async (length: number) => {
        const bytes = await read(length);
        if (bytes.length < length)
            throw new Error("The bundle ends in the middle of an entry.");
        return bytes;
    };
    const skip = async (length: number) => {
        for (let left = length; left > 0; left -= CHUNK)
            await readExactly(Math.min(CHUNK, left));
    };

    let names: string[] = [];
    // The name that a GNU long-name entry or a pax header gives the entry after it.
    let nextName: string | undefined;
    for (;;) {
        const block = await read(BLOCK);
        // An archive may stop after its last entry without the two empty blocks that should end it.
        if (block.length === 0) break;
        if (block.length < BLOCK)
            throw new Error("The bundle ends in the middle of a header.");
        if (block.every((byte) => byte === 0)) break;
        const header = parseHeader(block);
        const padding = paddingSize(header.size);

        if (header.type === "L" || header.type === "x") {
            if (header.size > MAX_NAME_ENTRY)
                throw new Error("The bundle has a name entry that is too large.");
            const data = await readExactly(header.size + padding);
            const value = data.subarray(0, header.size);
            nextName =
                header.type === "L" ? text(value) : (paxPath(value) ?? nextName);
            continue;
        }
        const name = nameFromPath(nextName ?? header.name);
        nextName = undefined;
        const kind = openedFileKind(name);
        if (!isRegularFile(header.type) || (kind !== "book" && kind !== "shelf")) {
            await skip(header.size + padding);
            continue;
        }
        const sink = await createFile(name);
        let whole = false;
        try {
            for (let left = header.size; left > 0; left -= CHUNK)
                await sink.write(await readExactly(Math.min(CHUNK, left)));
            whole = true;
        } finally {
            await sink.close();
            // A part of a file, as on a device that fills up, would take the space that checking the files before
            // it needs.
            if (!whole) {
                await sink.remove();
                if (names.includes(name)) {
                    names = names.filter((n) => n !== name);
                    onUnpacked?.(names);
                }
            }
        }
        await skip(padding);
        if (!names.includes(name)) names = [...names, name];
        onUnpacked?.(names);
    }
    return names;
}

type Header = { name: string; size: number; type: string };

// The number of zeros that fill an entry's data of `size` bytes out to a whole block.
function paddingSize(size: number): number {
    return (BLOCK - (size % BLOCK)) % BLOCK;
}

// The sum of the header's bytes, with its own eight checksum bytes counted as spaces.
function checksum(block: Uint8Array): number {
    let sum = 0;
    block.forEach((byte, i) => (sum += i >= 148 && i < 156 ? 32 : byte));
    return sum;
}

function parseHeader(block: Uint8Array): Header {
    if (parseNumber(block.subarray(148, 156)) !== checksum(block))
        throw new Error("The bundle is not a tar archive.");

    const name = text(block.subarray(0, 100));
    // A ustar header may put the start of a long path in its prefix field.
    const prefix =
        text(block.subarray(257, 262)) === "ustar"
            ? text(block.subarray(345, 500))
            : "";
    return {
        name: prefix ? `${prefix}/${name}` : name,
        size: parseNumber(block.subarray(124, 136)),
        type: String.fromCharCode(block[156]),
    };
}

// "0" is a file; an old archive gives NUL; "7" is a contiguous file, which readers treat as a file.
function isRegularFile(type: string): boolean {
    return type === "0" || type === "\0" || type === "7";
}

// An octal number in ASCII, or for a large number, GNU's base-256 form, which sets the field's first bit.
function parseNumber(field: Uint8Array): number {
    if (field[0] & 0x80) {
        let value = field[0] & 0x7f;
        for (let i = 1; i < field.length; i++) value = value * 256 + field[i];
        return value;
    }
    const digits = text(field).trim();
    return digits ? parseInt(digits, 8) : 0;
}

// The path in a pax header's records, each "<length> <key>=<value>\n", where the length counts the record's bytes.
function paxPath(data: Uint8Array): string | undefined {
    let path: string | undefined;
    let start = 0;
    while (start < data.length) {
        const space = data.indexOf(0x20, start);
        if (space < 0) break;
        const length = parseInt(text(data.subarray(start, space)), 10);
        if (!(length > 0)) break;
        const record = text(data.subarray(space + 1, start + length - 1));
        if (record.startsWith("path=")) path = record.slice("path=".length);
        start += length;
    }
    return path;
}

// UTF-8 text up to the first NUL. Names that are not UTF-8 are read as Latin-1.
function text(bytes: Uint8Array): string {
    const end = bytes.indexOf(0);
    const used = end < 0 ? bytes : bytes.subarray(0, end);
    let escaped = "";
    used.forEach((byte) => (escaped += `%${byte.toString(16).padStart(2, "0")}`));
    try {
        return decodeURIComponent(escaped);
    } catch {
        return String.fromCharCode(...used);
    }
}

/** A book or shelf file, opened to read from its start. */
export type FileSource = {
    read: ReadBytes;
    close(): void | Promise<void>;
};

/** A book or shelf file to put into a bundle. */
export type BundleEntry = {
    /** The file's name, without any folder. */
    name: string;
    /** Its size in bytes. */
    size: number;
    open(): FileSource | Promise<FileSource>;
};

/**
 * The name under which a file goes into a bundle. A `.bloompub` goes in as `.bloomd`, as the existing Bloom Reader puts
 * it, and a shelf keeps its name.
 */
export function nameInBundle(name: string): string {
    return name.toLowerCase().endsWith(".bloompub")
        ? name.slice(0, -".bloompub".length) + ".bloomd"
        : name;
}

/**
 * The names under which the files go into one bundle: each one's nameInBundle, with ` (2)`, ` (3)` and so on before
 * the extension of a name that would arrive as the same file as an earlier one. Two books whose names differ only in
 * the case of `.bloompub` both go in as `.bloomd`, and the receiver would keep only the last.
 */
export function namesInBundle(names: string[]): string[] {
    const taken = new Set<string>();
    return names.map((original) => {
        const name = nameInBundle(original);
        const dot = name.lastIndexOf(".");
        const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
        let unique = name;
        let key = savedFileName(unique);
        for (let n = 2; taken.has(key); n++) {
            unique = `${stem} (${n})${extension}`;
            key = savedFileName(unique);
        }
        taken.add(key);
        return unique;
    });
}

// The largest size that a ustar header's eleven octal digits hold.
const MAX_ENTRY_SIZE = 0o77777777777;
const NAME_FIELD = 100;

/**
 * Writes a Bloom bundle of the files, as the existing Bloom Reader writes one to share books: a tar archive with each
 * file under namesInBundle, without any folder, and a GNU long-name entry before a name that does not fit in a header,
 * so that the existing Bloom Reader and unpackBundle can both read it. It throws when a file is not as long as its
 * `size` says, and when writing throws; it never closes `sink`.
 */
export async function packBundle(
    entries: BundleEntry[],
    sink: Pick<FileSink, "write">
): Promise<void> {
    const mtime = Math.floor(Date.now() / 1000);
    const names = namesInBundle(entries.map((entry) => entry.name));
    for (const [i, entry] of entries.entries()) {
        if (entry.size > MAX_ENTRY_SIZE)
            throw new Error(`${entry.name} is too large for a bundle.`);
        const name = utf8(names[i]);
        // Apache Commons Compress, which the existing Bloom Reader uses, writes a long name for 100 bytes or more.
        if (name.length >= NAME_FIELD) {
            const data = new Uint8Array(name.length + 1);
            data.set(name);
            await sink.write(header(utf8("././@LongLink"), data.length, "L", mtime));
            await sink.write(data);
            await sink.write(padding(data.length));
        }
        await sink.write(header(name.subarray(0, NAME_FIELD), entry.size, "0", mtime));
        const source = await entry.open();
        try {
            for (let left = entry.size; left > 0; ) {
                const bytes = await source.read(Math.min(CHUNK, left));
                if (bytes.length === 0)
                    throw new Error(`${entry.name} is shorter than its size.`);
                await sink.write(bytes);
                left -= bytes.length;
            }
        } finally {
            await source.close();
        }
        await sink.write(padding(entry.size));
    }
    // Two empty blocks end the archive.
    await sink.write(new Uint8Array(2 * BLOCK));
}

function padding(size: number): Uint8Array {
    return new Uint8Array(paddingSize(size));
}

function header(name: Uint8Array, size: number, type: string, mtime: number): Uint8Array {
    const block = new Uint8Array(BLOCK);
    const put = (offset: number, value: string) => block.set(utf8(value), offset);
    const octal = (value: number, digits: number) =>
        value.toString(8).padStart(digits, "0") + "\0";
    block.set(name, 0);
    put(100, octal(0o644, 7));
    put(108, octal(0, 7));
    put(116, octal(0, 7));
    put(124, octal(size, 11));
    put(136, octal(mtime, 11));
    put(156, type);
    put(257, "ustar\0" + "00");
    put(148, checksum(block).toString(8).padStart(6, "0") + "\0 ");
    return block;
}

// The UTF-8 bytes of the text.
function utf8(value: string): Uint8Array {
    const escaped = encodeURIComponent(value);
    const bytes: number[] = [];
    for (let i = 0; i < escaped.length; i++) {
        if (escaped[i] === "%") {
            bytes.push(parseInt(escaped.slice(i + 1, i + 3), 16));
            i += 2;
        } else bytes.push(escaped.charCodeAt(i));
    }
    return new Uint8Array(bytes);
}
