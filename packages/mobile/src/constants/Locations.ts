import { Paths } from "expo-file-system";
import { Path } from "bloom-reader-shared/util/Path";
import { appFolder } from "./appFolder";

/** The app's folders, each as a file:// URL. */
export const Locations = {
    CacheFolder: Paths.cache.uri,

    WebRootFolder: Path.join(Paths.cache.uri, "www"),

    // The files extracted from the book that is open. The existing Bloom Reader uses the same name.
    OpenBookFolder: Path.join(Paths.cache.uri, "currentbook"),

    BooksFolder: Path.join(appFolder, "Books"),

    ThumbsFolder: Path.join(appFolder, "thumbs"),

    // The files that sharing makes, which wait there for the app that the user shares them with.
    ShareFolder: Path.join(Paths.cache.uri, "tempForSharing"),

    // Not in the cache, which the system may empty before a finished download has been moved to the books folder.
    DownloadsFolder: Path.join(appFolder, "bl-downloads"),
};
