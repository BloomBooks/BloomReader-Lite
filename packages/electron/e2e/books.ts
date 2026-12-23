import fs from "node:fs";
import path from "node:path";
import { bookOf } from "../src/testBooks";

/** A minute of silence, which is long enough for a jump into it to need a part of the file. */
function silentMinute(): Buffer {
    const rate = 8000;
    const size = rate * 60;
    const header = Buffer.alloc(44);
    header.write("RIFF", 0);
    header.writeUInt32LE(36 + size, 4);
    header.write("WAVEfmt ", 8);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(rate, 24);
    header.writeUInt32LE(rate, 28);
    header.writeUInt16LE(1, 32);
    header.writeUInt16LE(8, 34);
    header.write("data", 36);
    header.writeUInt32LE(size, 40);
    return Buffer.concat([header, Buffer.alloc(size, 128)]);
}

/**
 * The bytes of a book of one page that Bloom Player shows, with its title for text, and with a sound in it.
 * @param html More of the page.
 * @param more More of the book's files, by name.
 * @param activity The name of the page's activity. Bloom Player looks in the book for the script of one that it does not know.
 */
export function readableBook(title: string, tags: string[] = [], html = "", more: Record<string, string> = {}, activity = ""): Buffer {
    const page = `<div class="bloom-page Device16x9Portrait ${activity && "bloom-interactive-page"}" id="page1" data-page-number="1" ${activity && `data-activity="${activity}"`}><div class="marginBox">
        <div class="bloom-translationGroup"><div class="bloom-editable bloom-content1 bloom-visibility-code-on" lang="en">
        <p>${title}</p></div></div>${html}</div></div>`;
    const files = {
        [`${title}.htm`]: `<!doctype html><html><head><title>${title}</title></head><body>${page}</body></html>`,
        "audio/silence.wav": silentMinute(),
        ...more,
    };
    return bookOf(title, files, tags);
}

/** Writes a file into a folder, which it makes, and gives its path. */
export function writeFile(folder: string, name: string, content: Buffer | string): string {
    fs.mkdirSync(folder, { recursive: true });
    const file = path.join(folder, name);
    fs.writeFileSync(file, content);
    return file;
}
