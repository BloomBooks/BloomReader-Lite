import { readFileSync } from "node:fs";
import { describe, expect, test } from "vite-plus/test";
import {
    BundleEntry,
    FileSink,
    nameInBundle,
    namesInBundle,
    packBundle,
    ReadBytes,
    unpackBundle,
} from "./bundle";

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

/** Unpacks into memory, and gives the names of the whole files in order, and the files written and whether each was closed. */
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
            remove: () => {
                files.delete(name);
            },
        };
    };
    const names: string[] = [];
    await unpackBundle(reader(bytes), createFile, (name) => void names.push(name));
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

    test("refuses a bundle that ends in the middle of an entry, after closing and removing the file it was writing", async () => {
        // Cut off in the middle of Big.bloompub, the last entry.
        const bundle = fixture("gnu-long-names.bloombundle");
        const files = new Map<string, boolean>();
        const removed: string[] = [];
        const whole: string[] = [];
        const truncated = bundle.subarray(0, bundle.length - 30000);
        await expect(
            unpackBundle(
                reader(truncated),
                (name) => {
                    files.set(name, false);
                    return {
                        write: async () => {},
                        close: () => {
                            files.set(name, true);
                        },
                        remove: () => {
                            expect(files.get(name)).toBe(true);
                            removed.push(name);
                        },
                    };
                },
                (name) => {
                    whole.push(name);
                }
            )
        ).rejects.toThrow("middle of an entry");
        expect(files.get("Big.bloompub")).toBe(true);
        // Only the file cut off is removed, after it is closed.
        expect(removed).toEqual(["Big.bloompub"]);
        // Each whole file is reported as it is written, and the one cut off is not.
        expect(whole).toEqual(["First Book.bloompub", LONG_NAME, "animals.bloomshelf"]);
    });

    test("hands over each whole file before it writes the next, and waits for the caller to finish with it", async () => {
        const bundle = new Uint8Array([
            ...tarEntry("A.bloompub", "first a"),
            ...tarEntry("B.bloompub", "b"),
            // Says it holds 2000 bytes, but the archive ends after 10.
            ...tarEntry("A.bloompub", "x".repeat(2000)).subarray(0, 512 + 10),
        ]);
        const events: string[] = [];
        await expect(
            unpackBundle(
                reader(bundle),
                (name) => {
                    events.push(`create ${name}`);
                    return { write: async () => {}, close: () => {}, remove: () => void events.push(`remove ${name}`) };
                },
                async (name) => {
                    await new Promise((resolve) => setTimeout(resolve, 1));
                    events.push(`whole ${name}`);
                }
            )
        ).rejects.toThrow("middle of an entry");
        expect(events).toEqual([
            "create A.bloompub",
            "whole A.bloompub",
            "create B.bloompub",
            "whole B.bloompub",
            "create A.bloompub",
            "remove A.bloompub",
        ]);
    });

    test("stops at a whole file that the caller fails to deal with", async () => {
        const bundle = new Uint8Array([...tarEntry("A.bloompub", "a"), ...tarEntry("B.bloompub", "b")]);
        const created: string[] = [];
        await expect(
            unpackBundle(
                reader(bundle),
                (name) => {
                    created.push(name);
                    return { write: async () => {}, close: () => {}, remove: () => {} };
                },
                () => {
                    throw new Error("No space left on device");
                }
            )
        ).rejects.toThrow("No space left");
        expect(created).toEqual(["A.bloompub"]);
    });

    test.each(["L", "x"])(
        "refuses a %s name entry too large to be a name, without reading it",
        async (type) => {
            const block = tarHeader("././@LongLink", 0o77777777777, type); // about 8 GB
            const lengths: number[] = [];
            const read: ReadBytes = async (length) => {
                lengths.push(length);
                return lengths.length === 1 ? block : new Uint8Array(length);
            };
            await expect(unpackBundle(read, () => ({ write: async () => {}, close: () => {}, remove: () => {} }), () => {})).rejects.toThrow(
                "too large"
            );
            expect(lengths).toEqual([512]);
        }
    );
});

/** A GNU tar header for an entry of this name, size and type. */
function tarHeader(name: string, size: number, type: string): Uint8Array {
    const block = new Uint8Array(512);
    const put = (offset: number, text: string) => block.set(new TextEncoder().encode(text), offset);
    put(0, name);
    put(124, size.toString(8).padStart(11, "0"));
    put(156, type);
    put(257, "ustar  ");
    put(148, "        ");
    const sum = block.reduce((total, byte) => total + byte, 0);
    put(148, `${sum.toString(8).padStart(6, "0")}\0 `);
    return block;
}

/** A tar entry of a regular file, with its header and padding. */
function tarEntry(name: string, content: string): Uint8Array {
    const data = new TextEncoder().encode(content);
    const entry = new Uint8Array(512 + Math.ceil(data.length / 512) * 512);
    entry.set(tarHeader(name, data.length, "0"));
    entry.set(data, 512);
    return entry;
}

/** A file in memory, for packBundle, that records whether it was closed. */
function entry(name: string, content: string | Uint8Array) {
    const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
    const state = { closed: false };
    const value: BundleEntry = {
        name,
        size: bytes.length,
        open: () => ({
            read: reader(bytes),
            close: () => {
                state.closed = true;
            },
        }),
    };
    return { entry: value, state };
}

/** Packs the entries into one array of bytes. */
async function pack(entries: BundleEntry[]): Promise<Uint8Array> {
    const chunks: Uint8Array[] = [];
    await packBundle(entries, {
        write: async (chunk) => {
            chunks.push(chunk.slice());
        },
    });
    return new Uint8Array(Buffer.concat(chunks));
}

describe("nameInBundle", () => {
    test("puts a .bloompub in as .bloomd, as the existing Bloom Reader does, and keeps other names", () => {
        expect(nameInBundle("The Moon.bloompub")).toBe("The Moon.bloomd");
        expect(nameInBundle("Upper.BLOOMPUB")).toBe("Upper.bloomd");
        expect(nameInBundle("animals.bloomshelf")).toBe("animals.bloomshelf");
    });
});

describe("namesInBundle", () => {
    test("numbers a name that would arrive as the same file as an earlier one, and leaves other names alone", () => {
        expect(
            namesInBundle([
                "Moon.bloompub",
                "Moon.BLOOMPUB",
                "Moon.bloomd",
                "Moon (2).bloompub",
                "moon.bloompub",
                "animals.bloomshelf",
                "animals.bloomshelf",
            ])
        ).toEqual([
            "Moon.bloomd",
            "Moon (2).bloomd",
            "Moon (3).bloomd",
            "Moon (2) (2).bloomd",
            "moon.bloomd",
            "animals.bloomshelf",
            "animals (2).bloomshelf",
        ]);
    });
});

describe("packBundle", () => {
    test("writes books and shelves that unpackBundle reads back, books as .bloomd, in the order given", async () => {
        const big = "0123456789\n".repeat(30000);
        const files = [
            entry("First Book.bloompub", "book one bytes"),
            entry("animals.bloomshelf", '{"id":"animals"}'),
            entry("Big.bloompub", big),
        ];
        const bundle = await pack(files.map((f) => f.entry));

        expect(bundle.length % 512).toBe(0);
        const { names, text } = await unpack(bundle);
        expect(names).toEqual(["First Book.bloomd", "animals.bloomshelf", "Big.bloomd"]);
        expect(text("First Book.bloomd")).toBe("book one bytes");
        expect(text("animals.bloomshelf")).toBe('{"id":"animals"}');
        expect(text("Big.bloomd")).toBe(big);
        expect(files.every((f) => f.state.closed)).toBe(true);
    });

    test("writes a GNU long-name entry for a name of 100 bytes or more, and a UTF-8 name", async () => {
        const long = `${"Ñ".repeat(60)}.bloompub`; // 120 bytes in UTF-8, so the name is longer than the header's field
        const exactly100 = `${"a".repeat(93)}.bloomd`;
        const bundle = await pack([
            entry(long, "long"),
            entry(exactly100, "hundred"),
            entry("Ñandú.bloompub", "short"),
        ].map((f) => f.entry));

        // The first header is the long-name entry, as GNU tar and the existing Bloom Reader write it.
        expect(new TextDecoder().decode(bundle.subarray(0, 13))).toBe("././@LongLink");
        expect(String.fromCharCode(bundle[156])).toBe("L");
        const { names, text } = await unpack(bundle);
        const longInBundle = `${"Ñ".repeat(60)}.bloomd`;
        expect(names).toEqual([longInBundle, exactly100, "Ñandú.bloomd"]);
        expect(text(longInBundle)).toBe("long");
        expect(text(exactly100)).toBe("hundred");
        expect(text("Ñandú.bloomd")).toBe("short");
    });

    test("keeps both of two books whose names differ only in the case of .bloompub", async () => {
        const bundle = await pack(
            [entry("Moon.bloompub", "first"), entry("Moon.BLOOMPUB", "second")].map((f) => f.entry)
        );
        const { names, text } = await unpack(bundle);
        expect(names).toEqual(["Moon.bloomd", "Moon (2).bloomd"]);
        expect(text("Moon.bloomd")).toBe("first");
        expect(text("Moon (2).bloomd")).toBe("second");
    });

    test("writes an empty archive, which unpacks to nothing, for no files", async () => {
        const bundle = await pack([]);
        expect(bundle).toEqual(new Uint8Array(1024));
        expect((await unpack(bundle)).names).toEqual([]);
    });

    test("refuses a file that is shorter than its size, after closing it", async () => {
        const short = entry("Short.bloompub", "abc");
        short.entry.size = 10;
        await expect(pack([short.entry])).rejects.toThrow("shorter than its size");
        expect(short.state.closed).toBe(true);
    });

    test("stops at the first write that throws, which is how a caller cancels it", async () => {
        const file = entry("Book.bloompub", "bytes");
        let writes = 0;
        await expect(
            packBundle([file.entry], {
                write: async () => {
                    if (++writes === 2) throw new Error("cancelled");
                },
            })
        ).rejects.toThrow("cancelled");
        expect(writes).toBe(2);
        expect(file.state.closed).toBe(true);
    });
});
