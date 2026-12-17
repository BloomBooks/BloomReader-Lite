/**
 * Fills ./mock-data/Books with the book that MockBackend.ts serves, so that the web app can be run in a
 * desktop browser. The book is the same sample book that the mobile app ships with.
 *
 * This script should be run from the root of packages/web.
 */

import { unzipSync } from "fflate";
import fs from "node:fs";
import path from "node:path";

const bookName = "The_Moon_and_the_Cap";
const sourcePath = `../mobile/assets/books/${bookName}.bloompub`;
const booksFolder = "./mock-data/Books";
const bookFolder = path.resolve(booksFolder, bookName);

fs.rmSync(bookFolder, { recursive: true, force: true });
fs.mkdirSync(bookFolder, { recursive: true });
fs.copyFileSync(sourcePath, `${booksFolder}/${bookName}.bloompub`);

for (const [name, contents] of Object.entries(
    unzipSync(fs.readFileSync(sourcePath))
)) {
    if (name.endsWith("/")) continue; // a folder entry
    const destination = path.resolve(bookFolder, name);
    if (!destination.startsWith(bookFolder + path.sep)) {
        throw new Error(`"${name}" would be extracted outside ${bookFolder}`);
    }
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, contents);
}

console.log(`[mockData.mts]: Extracted ${bookName} to ${bookFolder}`);
