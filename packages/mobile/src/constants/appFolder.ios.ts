import { Paths } from "expo-file-system";
import { Path } from "bloom-reader-shared/util/Path";

/**
 * The folder, as a file:// URL, that holds what the app keeps: a folder of its own in Library/Application Support, where
 * Apple asks apps to keep files that the user does not handle. Not in Documents, because Finder and the Files app show
 * that whole folder to the user once an app lets the user put files in it. Expo names no such folder, so its path comes
 * from that of Documents, which is beside Library.
 */
export const appFolder: string = Path.join(
    Paths.document.uri.replace(/Documents\/?$/, "Library/Application%20Support"),
    "BloomReader"
);
