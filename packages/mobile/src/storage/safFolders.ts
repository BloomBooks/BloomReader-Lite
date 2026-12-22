import { describeError } from "bloom-reader-shared/bridge/envelope";
import { Directory, File } from "expo-file-system";

/**
 * Whether the app may read a folder that the system's folder picker grants, through Android's Storage Access
 * Framework. Without the user's permission, Android answers that the folder is not there.
 */
export function canReadTree(treeUri: string): boolean {
    try {
        return new Directory(treeUri).exists;
    } catch {
        return false;
    }
}

/** The folders in a folder, by URI, and its files. */
export function listFolder(folderUri: string): { folders: string[]; files: File[] } {
    const entries = new Directory(folderUri).list();
    return {
        folders: entries.filter((e) => e instanceof Directory).map((e) => e.uri),
        files: entries.filter((e): e is File => e instanceof File),
    };
}

function isPickerCancelled(error: unknown): boolean {
    return (
        (error as { code?: unknown })?.code === "ERR_PICKER_CANCELLED" ||
        /cancel/i.test(describeError(error))
    );
}

/** Shows the system's folder picker at a folder, and gives the URI of the folder picked, or undefined for none. */
export async function pickFolder(initialUri: string): Promise<string | undefined> {
    try {
        return (await Directory.pickDirectoryAsync(initialUri)).uri;
    } catch (e) {
        if (isPickerCancelled(e)) return undefined;
        throw e;
    }
}
