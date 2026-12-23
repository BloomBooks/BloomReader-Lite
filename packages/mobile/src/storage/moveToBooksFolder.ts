import { fileIn } from "bloom-reader-shared/util/Path";
import { serialQueue } from "bloom-reader-shared/util/serialQueue";
import { Directory, File } from "expo-file-system";
import { Locations } from "../constants/Locations";
import { ensureFolder } from "../util/FileUtil";

// One at a time, because two files of the same name would take each other's place in the arriving folder.
const oneAtATime = serialQueue();

/**
 * Moves a book or shelf file into the books folder under a name, in place of any file of that name, and gives its new
 * path. Expo's move deletes the file that it replaces before it renames the new one, and an app that stopped between
 * the two would have neither. So the new file first goes to the arriving folder, where finishMovesToBooksFolder finds it
 * at the next start. All these folders are on one file system, so each move renames the file.
 *
 * Every book or shelf that arrives must come through here; only the sample book does not. Otherwise a file that a failed move left in the
 * arriving folder would take the place of a newer one at the next start.
 */
export function moveToBooksFolder(path: string, name: string): Promise<string> {
    return oneAtATime(async () => {
        ensureFolder(Locations.ArrivingFolder);
        const arriving = fileIn(Locations.ArrivingFolder, name);
        await new File(path).move(new File(arriving), { overwrite: true });
        return putInPlace(arriving, name);
    });
}

/** As the app starts, finishes the move that the app's stopping cut off, if any. */
export function finishMovesToBooksFolder(): Promise<void> {
    return oneAtATime(async () => {
        const folder = new Directory(Locations.ArrivingFolder);
        if (!folder.exists) return;
        for (const file of folder.list()) await putInPlace(file.uri, file.name);
    });
}

async function putInPlace(arriving: string, name: string): Promise<string> {
    ensureFolder(Locations.BooksFolder);
    const path = fileIn(Locations.BooksFolder, name);
    await new File(arriving).move(new File(path), { overwrite: true });
    return path;
}
