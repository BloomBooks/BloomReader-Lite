import { packBundle } from "bloom-reader-shared/books/bundle";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { crc32, deflateRawSync } from "node:zlib";

// What the tests make their books from.

/** Makes a new, empty folder for a test, and gives its path. */
export function newTestFolder(): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), "bloom-reader-electron-test-"));
}

/** The bytes of a zip with these files. */
export function zipOf(files: Record<string, string | Buffer>): Buffer {
    const locals: Buffer[] = [];
    const central: Buffer[] = [];
    let offset = 0;
    for (const [fileName, content] of Object.entries(files)) {
        const name = Buffer.from(fileName, "utf8");
        const data = Buffer.from(content);
        const packed = deflateRawSync(data);
        // The fields that both of the file's headers have: version, flags (UTF-8 names), method, time, date, crc, sizes.
        const common = Buffer.alloc(26);
        common.writeUInt16LE(20, 0);
        common.writeUInt16LE(0x0800, 2);
        common.writeUInt16LE(8, 4);
        common.writeUInt32LE(crc32(data), 10);
        common.writeUInt32LE(packed.length, 14);
        common.writeUInt32LE(data.length, 18);
        common.writeUInt16LE(name.length, 22);
        const attributes = Buffer.alloc(14);
        attributes.writeUInt32LE(offset, 10);
        const local = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), common, name, packed]);
        locals.push(local);
        central.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00", "latin1"), common, attributes, name]));
        offset += local.length;
    }
    const directory = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.write("PK\x05\x06", 0, "latin1");
    end.writeUInt16LE(central.length, 8);
    end.writeUInt16LE(central.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, directory, end]);
}

/** The bytes of a small book. */
export function bookOf(title: string, extraFiles: Record<string, string | Buffer> = {}, tags: string[] = []): Buffer {
    const allTitles = JSON.stringify({ en: title });
    return zipOf({
        "meta.json": JSON.stringify({ title, allTitles, bookInstanceId: `id of ${title}`, tags }),
        [`${title}.htm`]: `<html><body>${title}</body></html>`,
        ...extraFiles,
    });
}

/** The bytes of a bundle with these files. */
export async function bundleOf(files: Record<string, Buffer>): Promise<Buffer> {
    const chunks: Uint8Array[] = [];
    await packBundle(
        Object.entries(files).map(([name, content]) => ({
            name,
            size: content.length,
            open: () => {
                let at = 0;
                return {
                    read: async (length: number) => content.subarray(at, (at += length)),
                    close: () => {},
                };
            },
        })),
        { write: async (bytes) => void chunks.push(Buffer.from(bytes)) }
    );
    return Buffer.concat(chunks);
}
