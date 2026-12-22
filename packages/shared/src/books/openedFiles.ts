import { isBookFile, isShelfFile, nameFromPath } from "../util/FileUtil";

/** What the app does with a file that another app sent it or that the user picked. */
export type OpenedFileKind = "book" | "shelf" | "bundle";

/**
 * Some file transfer tools append this to a file's name. The existing Bloom Reader's intent filters accept it, and it
 * saves the file without it.
 */
const TRANSFER_SUFFIX = ".enc";

function withoutTransferSuffix(name: string): string {
    return name.toLowerCase().endsWith(TRANSFER_SUFFIX)
        ? name.slice(0, -TRANSFER_SUFFIX.length)
        : name;
}

/**
 * What to do with a file, chosen by its name as the existing Bloom Reader chooses: a `.bloompub` or `.bloomd` is a
 * book, a `.bloomshelf` a shelf and a `.bloombundle` a bundle of both, each also with `.enc` after it. Anything else is
 * not a Bloom Reader file. The name may be a path.
 */
export function openedFileKind(name: string): OpenedFileKind | undefined {
    const fileName = withoutTransferSuffix(nameFromPath(name));
    if (isBookFile(fileName)) return "book";
    if (isShelfFile(fileName)) return "shelf";
    if (fileName.toLowerCase().endsWith(".bloombundle")) return "bundle";
    return undefined;
}

/**
 * The name under which a book or shelf file is saved in the books folder: its own name without any folder or `.enc`,
 * and a `.bloomd` as a `.bloompub`, as the existing Bloom Reader's fixBloomd renames it.
 */
export function savedFileName(name: string): string {
    const saved = withoutTransferSuffix(nameFromPath(name));
    return saved.toLowerCase().endsWith(".bloomd")
        ? saved.slice(0, -".bloomd".length) + ".bloompub"
        : saved;
}

/**
 * The name of the book that a book file of this name may be a repeated download of, found as the existing Bloom
 * Reader's FixDuplicate finds it: a browser saves a second download of `Book.bloompub` as `Book (1).bloompub`. The text
 * before the last "(" loses its last space and everything after that space, and takes `.bloompub`. Undefined for a name
 * with no "(".
 */
export function repeatedDownloadOf(name: string): string | undefined {
    const index = name.lastIndexOf("(");
    if (index < 0) return undefined;
    let base = name.slice(0, index);
    const lastSpace = base.lastIndexOf(" ");
    if (lastSpace >= 0) base = base.slice(0, lastSpace);
    const original = `${base}.bloompub`;
    return original === name ? undefined : original;
}

/**
 * The name that a file was downloaded under and the number that a browser gave a repeated download of it: `Book.bloompub`
 * and 1 for `Book (1).bloompub`. The number is 0 for any other name, such as `Book (French).bloompub`, which stays whole.
 */
export function downloadOf(name: string): { of: string; number: number } {
    const match = /^(.*?) ?\((\d+)\)(\.\w+)$/.exec(name);
    return match ? { of: match[1] + match[3], number: Number(match[2]) } : { of: name, number: 0 };
}
