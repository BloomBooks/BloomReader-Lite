import { openedFileKind, savedFileName } from "./openedFiles";

/** A file found in a folder that the app looks in for lost books. */
export type FoundFile = {
    uri: string;
    /** The file's name, without any folder. */
    name: string;
    /** When the file last changed, in milliseconds since 1970. */
    modified: number;
};

/** The books and shelves among the files found: the only files that the existing Bloom Reader takes from a folder. */
export function booksAndShelves(found: FoundFile[]): FoundFile[] {
    return found.filter((file) => {
        const kind = openedFileKind(file.name);
        return kind === "book" || kind === "shelf";
    });
}

/**
 * The books and shelves among the files found, to import, oldest first. As in the existing Bloom Reader's move from
 * its `Bloom` folder through the Storage Access Framework, only books and shelves count, and a file is skipped when
 * the books folder has a file of the name that it would be saved under that is at least as new. Of several files found
 * that would be saved under one name, only the newest is imported.
 *
 * @param local The files in the books folder: each name, with when it last changed.
 */
export function booksToImport(
    found: FoundFile[],
    local: ReadonlyMap<string, number>
): FoundFile[] {
    const newestByName = new Map<string, FoundFile>();
    for (const file of booksAndShelves(found)) {
        const name = savedFileName(file.name);
        const other = newestByName.get(name);
        if (!other || file.modified > other.modified) newestByName.set(name, file);
    }
    return [...newestByName.entries()]
        .filter(([name, file]) => {
            const localModified = local.get(name);
            return localModified === undefined || localModified < file.modified;
        })
        .map(([, file]) => file)
        .sort((a, b) => a.modified - b.modified);
}
