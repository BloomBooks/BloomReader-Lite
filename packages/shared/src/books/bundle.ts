import { nameFromPath } from "../util/FileUtil";
import { openedFileKind } from "./openedFiles";

/**
 * Reads the next `length` bytes of a file, from where the last read ended. It gives fewer only at the end of the file.
 */
export type ReadBytes = (length: number) => Promise<Uint8Array>;

/** A file that an unpacked entry is written to. */
export type FileSink = {
    write(bytes: Uint8Array): Promise<void>;
    close(): void | Promise<void>;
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
 * shelf file is skipped. A name that comes again is written again; `createFile` must replace the file.
 *
 * It reads ustar headers, GNU long names, which the existing Bloom Reader writes, and pax paths. It throws when the
 * archive is not a tar archive or ends in the middle of an entry.
 */
export async function unpackBundle(
    read: ReadBytes,
    createFile: (name: string) => FileSink | Promise<FileSink>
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

    const names: string[] = [];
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
        const padding = (BLOCK - (header.size % BLOCK)) % BLOCK;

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
        try {
            for (let left = header.size; left > 0; left -= CHUNK)
                await sink.write(await readExactly(Math.min(CHUNK, left)));
        } finally {
            await sink.close();
        }
        await skip(padding);
        if (!names.includes(name)) names.push(name);
    }
    return names;
}

type Header = { name: string; size: number; type: string };

function parseHeader(block: Uint8Array): Header {
    // The checksum is the sum of the header's bytes, with its own eight bytes counted as spaces.
    let sum = 0;
    block.forEach((byte, i) => (sum += i >= 148 && i < 156 ? 32 : byte));
    if (parseNumber(block.subarray(148, 156)) !== sum)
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
