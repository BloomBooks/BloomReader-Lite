import { errorWithStack, logError } from "../util/ErrorLog";

/**
 * The files in a folder and in all the folders in it.
 * @param list Gives the folders and the files directly in a folder, and throws when it cannot read the folder. Such a
 * folder is logged and skipped.
 * @param caller Names the caller in the log.
 */
export function filesInTree<F>(
    list: (folderUri: string) => { folders: string[]; files: F[] },
    folderUri: string,
    caller: string
): F[] {
    let listing: ReturnType<typeof list>;
    try {
        listing = list(folderUri);
    } catch (e) {
        logError(`[${caller}] Could not read ${folderUri}: ${errorWithStack(e)}`);
        return [];
    }
    return [...listing.files, ...listing.folders.flatMap((folder) => filesInTree(list, folder, caller))];
}
