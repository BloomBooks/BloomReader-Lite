import { Paths } from "expo-file-system";
import { Path } from "../util/Path";

export class Locations {
    public static CacheFolder = Paths.cache.uri;

    public static WebRootFolder = Path.join(Paths.cache.uri, "www");

    public static BooksFolder = Path.join(Paths.document.uri, "Books");

    public static ThumbsFolder = Path.join(Paths.document.uri, "thumbs");
}
