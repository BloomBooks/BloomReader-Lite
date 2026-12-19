import { openedFileKind, savedFileName } from "./openedFiles";

/**
 * The folder "Bloom" at the root of the phone's shared storage, which the existing Bloom Reader used for its books and
 * which Bloom Editor copies books into over USB, as the Storage Access Framework names it: the tree that the folder
 * picker grants, and the document that the picker opens at, as the existing Bloom Reader's SAFUtilities names them.
 */
export const OLD_BLOOM_FOLDER_TREE =
    "content://com.android.externalstorage.documents/tree/primary%3ABloom";
export const OLD_BLOOM_FOLDER_DOCUMENT =
    "content://com.android.externalstorage.documents/document/primary%3ABloom";

/** A file found in a folder that the app looks in for lost books. */
export type FoundFile = {
    uri: string;
    /** The file's name, without any folder. */
    name: string;
    /** When the file last changed, in milliseconds since 1970. */
    modified: number;
};

/**
 * How the app remembers a book or shelf file that a search found, so that a book that the user deleted later, or one
 * that cannot be read, is not imported again each time the app comes to the front. A file that changes gets a new key.
 */
export function foundKey(file: FoundFile): string {
    return `${file.uri}|${file.modified}`;
}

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
 * that would be saved under one name, only the newest is imported. A file whose key is in `foundBefore` is skipped
 * too.
 *
 * @param local The files in the books folder: each name, with when it last changed.
 */
export function booksToImport(
    found: FoundFile[],
    local: ReadonlyMap<string, number>,
    foundBefore: ReadonlySet<string> = new Set()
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
            if (localModified !== undefined && localModified >= file.modified) return false;
            return !foundBefore.has(foundKey(file));
        })
        .map(([, file]) => file)
        .sort((a, b) => a.modified - b.modified);
}
