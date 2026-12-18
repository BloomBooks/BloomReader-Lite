import { Paths } from "expo-file-system";
import { Path } from "../util/Path";

export class Locations {
    public static CacheFolder = Paths.cache.uri;

    public static WebRootFolder = Path.join(Paths.cache.uri, "www");

    public static BooksFolder = Path.join(Paths.document.uri, "Books");

    public static ThumbsFolder = Path.join(Paths.document.uri, "thumbs");

    // Not in the cache, which the system may empty before a finished download has been moved to the books folder.
    public static DownloadsFolder = Path.join(Paths.document.uri, "bl-downloads");
}
