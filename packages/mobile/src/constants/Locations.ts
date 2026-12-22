import { Paths } from "expo-file-system";
import { Path } from "../util/Path";

export class Locations {
    public static CacheFolder = Paths.cache.uri;

    public static WebRootFolder = Path.join(Paths.cache.uri, "www");

    // The book that is open, unpacked. The existing Bloom Reader uses the same name.
    public static OpenBookFolder = Path.join(Paths.cache.uri, "currentbook");

    public static BooksFolder = Path.join(Paths.document.uri, "Books");

    public static ThumbsFolder = Path.join(Paths.document.uri, "thumbs");

    // The files that sharing makes, which wait there for the app that the user shares them with.
    public static ShareFolder = Path.join(Paths.cache.uri, "tempForSharing");

    // Not in the cache, which the system may empty before a finished download has been moved to the books folder.
    public static DownloadsFolder = Path.join(Paths.document.uri, "bl-downloads");
}
