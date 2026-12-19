import { nameFromPath } from "../util/FileUtil";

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
    const lower = withoutTransferSuffix(nameFromPath(name)).toLowerCase();
    if (lower.endsWith(".bloompub") || lower.endsWith(".bloomd")) return "book";
    if (lower.endsWith(".bloomshelf")) return "shelf";
    if (lower.endsWith(".bloombundle")) return "bundle";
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
