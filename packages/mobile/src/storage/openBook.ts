import { serialQueue } from "bloom-reader-shared/util/serialQueue";
import { findHtmFile } from "../util/FileUtil";
import { openBookForReading } from "./BookStorage";

/** What opening a book needs from the device. Tests give it a fake. */
export type BookOpenerDevice = {
    /** Unpacks a book into the folder of the open book, in place of the book there, and gives the folder's path. */
    unpack: (bookPath: string) => Promise<string>;
    /** The name of the HTML file of the book in a folder. Throws when it has none. */
    htmlFileIn: (folder: string) => string;
};

const device: BookOpenerDevice = { unpack: openBookForReading, htmlFileIn: findHtmFile };

/**
 * Makes the function that unpacks a book to read it. Every book goes into the same folder, so requests run one at a
 * time: two at once would mix their files, or delete each other's. The last book asked for is the one that stays.
 */
export function createBookOpener(d: BookOpenerDevice = device) {
    const oneAtATime = serialQueue();
    return (bookPath: string): Promise<{ folder: string; htmlFile: string }> =>
        oneAtATime(async () => {
            const folder = await d.unpack(bookPath);
            return { folder, htmlFile: d.htmlFileIn(folder) };
        });
}
