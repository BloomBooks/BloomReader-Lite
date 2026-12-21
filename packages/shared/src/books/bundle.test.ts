import { readFileSync } from "node:fs";
import { describe, expect, test } from "vite-plus/test";
import { FileSink, ReadBytes, unpackBundle } from "./bundle";

// gnu-long-names.bloombundle was made by GNU tar 1.35 with --format=gnu, as the existing Bloom Reader writes bundles. It
// holds, in order: "First Book.bloompub", a .bloomd whose name is longer than a tar header's 100 bytes,
// "animals.bloomshelf", "readme.txt", the folder "sub" and "sub/Big.bloompub", 300000 bytes of "0123456789\n" repeated.
// pax-utf8-name.bloombundle was made by bsdtar 3.8.9 with --format=pax, and holds "Ñandú.bloompub", "ünïcode" in UTF-8.
const fixture = (name: string) =>
    new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

const LONG_NAME =
    "A book whose title is long enough that its file name needs more than the hundred bytes of a tar header.bloomd";

/** Reads the bytes as a file handle would: fewer than asked only at the end. */
function reader(bytes: Uint8Array): ReadBytes {
    let offset = 0;
    return async (length) => {
        const chunk = bytes.subarray(offset, offset + length);
        offset += chunk.length;
        return chunk;
    };
}

/** Unpacks into memory, and gives the files written and whether each was closed. */
async function unpack(bytes: Uint8Array) {
    const files = new Map<string, { chunks: Uint8Array[]; closed: boolean }>();
    const createFile = (name: string): FileSink => {
        const file = { chunks: [] as Uint8Array[], closed: false };
        files.set(name, file);
        return {
            write: async (chunk) => {
                // A copy, because a reader may use its buffer again.
                file.chunks.push(chunk.slice());
            },
            close: () => {
                file.closed = true;
            },
        };
    };
    const names = await unpackBundle(reader(bytes), createFile);
    const text = (name: string) =>
        new TextDecoder().decode(Buffer.concat(files.get(name)!.chunks));
    return { names, files, text };
}

describe("unpackBundle", () => {
    test("writes each book and shelf of a GNU tar bundle under its own name, without its folder", async () => {
        const { names, files, text } = await unpack(fixture("gnu-long-names.bloombundle"));
        expect(names).toEqual([
            "First Book.bloompub",
            LONG_NAME,
            "animals.bloomshelf",
            "Big.bloompub",
        ]);
        expect(text("First Book.bloompub")).toBe("book one bytes");
        expect(text(LONG_NAME)).toBe("long book bytes");
        expect(JSON.parse(text("animals.bloomshelf")).id).toBe("animals");
        // Larger than one read, so it arrives in more than one piece.
        const big = text("Big.bloompub");
        expect(big.length).toBe(300000);
        expect(big).toBe("0123456789\n".repeat(30000).slice(0, 300000));
        expect([...files.values()].every((file) => file.closed)).toBe(true);
    });

    test("skips entries that are not books or shelves", async () => {
        const { files } = await unpack(fixture("gnu-long-names.bloombundle"));
        expect(files.has("readme.txt")).toBe(false);
        expect(files.has("sub")).toBe(false);
    });

    test("reads a UTF-8 name from a pax header", async () => {
        const { names, text } = await unpack(fixture("pax-utf8-name.bloombundle"));
        expect(names).toEqual(["Ñandú.bloompub"]);
        expect(text("Ñandú.bloompub")).toBe("ünïcode");
    });

    test("gives no names for an archive with no entries", async () => {
        const { names } = await unpack(new Uint8Array(1024));
        expect(names).toEqual([]);
    });

    test("refuses a file that is not a tar archive", async () => {
        const zip = new Uint8Array(1024);
        zip.set([0x50, 0x4b, 0x03, 0x04]); // a zip file's signature
        await expect(unpack(zip)).rejects.toThrow("not a tar archive");
        await expect(unpack(new TextEncoder().encode("hello"))).rejects.toThrow(
            "middle of a header"
        );
    });

    test("refuses a bundle that ends in the middle of an entry, after closing the file it was writing", async () => {
        // Cut off in the middle of Big.bloompub, the last entry.
        const bundle = fixture("gnu-long-names.bloombundle");
        const files = new Map<string, boolean>();
        const truncated = bundle.subarray(0, bundle.length - 30000);
        await expect(
            unpackBundle(reader(truncated), (name) => {
                files.set(name, false);
                return {
                    write: async () => {},
                    close: () => {
                        files.set(name, true);
                    },
                };
            })
        ).rejects.toThrow("middle of an entry");
        expect(files.get("Big.bloompub")).toBe(true);
    });

    test.each(["L", "x"])(
        "refuses a %s name entry too large to be a name, without reading it",
        async (type) => {
            const block = new Uint8Array(512);
            const put = (offset: number, text: string) =>
                block.set(new TextEncoder().encode(text), offset);
            put(0, "././@LongLink");
            put(124, "77777777777"); // about 8 GB, in octal
            put(156, type);
            put(257, "ustar  ");
            put(148, "        ");
            const sum = block.reduce((total, byte) => total + byte, 0);
            put(148, `${sum.toString(8).padStart(6, "0")}\0 `);
            const lengths: number[] = [];
            const read: ReadBytes = async (length) => {
                lengths.push(length);
                return lengths.length === 1 ? block : new Uint8Array(length);
            };
            await expect(unpackBundle(read, () => ({ write: async () => {}, close: () => {} }))).rejects.toThrow(
                "too large"
            );
            expect(lengths).toEqual([512]);
        }
    );
});
