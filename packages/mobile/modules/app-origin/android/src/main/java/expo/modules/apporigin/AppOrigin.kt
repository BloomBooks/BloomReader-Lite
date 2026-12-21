package expo.modules.apporigin

import java.io.File

/**
 * What the app's origins serve. This file uses nothing from
 * Android, so that its unit tests run on the JVM; AppOriginModule turns its answers into WebView responses.
 *
 * - `https://appassets.androidplatform.net/www/`: the web bundle and Bloom Player (the cache's `www` folder, which the
 *   app fills as it starts). Under `www/bloom-player/host/fonts/`, the Andika fonts by the names that Bloom Player asks
 *   for, as the existing Bloom Reader's ReaderWebViewClient serves them.
 * - `https://appassets.androidplatform.net/thumbs/`: the books' thumbnails.
 * - `https://book.appassets.androidplatform.net/`: the open book (the cache's `currentbook` folder). It is an origin of
 *   its own, so that a book's script, such as an activity's, cannot reach the book list or the bridge's script.
 *
 * `appassets.androidplatform.net` is the domain that Google keeps for WebViewAssetLoader, so it never reaches a real
 * server. Any other path on either host is refused. Requests to other hosts are left to the WebView.
 */
object AppOrigin {
  const val HOST = "appassets.androidplatform.net"
  const val ORIGIN = "https://$HOST"
  const val BOOK_HOST = "book.$HOST"
  const val BOOK_ORIGIN = "https://$BOOK_HOST"

  const val FONTS_PATH = "/www/bloom-player/host/fonts/"

  /** Each name that Bloom Player may ask for, with the font file in the module's assets (`fonts/Andika/`). */
  val FONT_FILES = mapOf(
    "Andika New Basic" to "Andika-Regular.ttf",
    "Andika" to "Andika-Regular.ttf",
    "Andika New Basic Bold" to "Andika-Bold.ttf",
    "Andika Bold" to "Andika-Bold.ttf",
    "Andika New Basic Italic" to "Andika-Italic.ttf",
    "Andika Italic" to "Andika-Italic.ttf",
    "Andika New Basic Bold Italic" to "Andika-BoldItalic.ttf",
    "Andika Bold Italic" to "Andika-BoldItalic.ttf",
  )

  /** The folders that the origins serve. */
  data class Folders(val webRoot: File, val thumbs: File, val book: File)

  sealed interface Route {
    /** A file in a folder, by its path below the folder, which may climb out of it (see [fileIn]). */
    data class FromFolder(val folder: File, val relativePath: String, val forBookOrigin: Boolean) : Route

    /** An Andika font, by its file in the module's assets. */
    data class Font(val fileName: String) : Route

    /** Answered with 403. */
    data object Refused : Route

    /** Left to the WebView. */
    data object PassThrough : Route
  }

  /**
   * Where a request is answered from.
   * @param path The URL's path, decoded, as android.net.Uri's getPath gives it.
   */
  fun route(scheme: String?, host: String?, path: String?, folders: Folders): Route {
    val p = path ?: ""
    if (scheme == "https" && host == BOOK_HOST) {
      return Route.FromFolder(folders.book, p.removePrefix("/"), forBookOrigin = true)
    }
    if (scheme == "https" && host == HOST) {
      if (p.startsWith(FONTS_PATH)) {
        val file = FONT_FILES[p.removePrefix(FONTS_PATH)]
        return if (file != null) Route.Font(file) else Route.Refused
      }
      if (p.startsWith("/www/")) return Route.FromFolder(folders.webRoot, p.removePrefix("/www/"), false)
      if (p.startsWith("/thumbs/")) return Route.FromFolder(folders.thumbs, p.removePrefix("/thumbs/"), false)
      return Route.Refused
    }
    return Route.PassThrough
  }

  /**
   * The file at `relativePath` in the folder, or null when there is no such file or the path leads out of the folder,
   * such as with "..", which a URL can carry encoded as `..%2F`.
   */
  fun fileIn(folder: File, relativePath: String): File? {
    val root = folder.canonicalFile
    val file = File(root, relativePath).canonicalFile
    if (!file.path.startsWith(root.path + File.separator) || !file.isFile) return null
    return file
  }

  sealed interface RangeAnswer {
    /** The whole file, with 200. */
    data object Whole : RangeAnswer

    /** Bytes `start` to `end`, both included, with 206. */
    data class Part(val start: Long, val end: Long) : RangeAnswer

    /** A range that the file does not have, with 416. */
    data object Unsatisfiable : RangeAnswer
  }

  private val RANGE = Regex("""bytes=(\d*)-(\d*)""")

  /**
   * What to send for a request's `Range` header, for a file of `length` bytes. Audio and video seek with such requests.
   * A header of any other form, such as one that asks for several ranges, gets the whole file, as HTTP allows.
   */
  fun rangeOf(header: String?, length: Long): RangeAnswer {
    val match = header?.let { RANGE.matchEntire(it.trim()) } ?: return RangeAnswer.Whole
    val (first, last) = match.destructured
    if (first.isEmpty() && last.isEmpty()) return RangeAnswer.Whole
    val start: Long
    val end: Long
    if (first.isEmpty()) {
      // The last `last` bytes.
      start = maxOf(0L, length - (last.toLongOrNull() ?: 0L))
      end = length - 1
    } else {
      start = first.toLongOrNull() ?: return RangeAnswer.Unsatisfiable
      end = minOf(last.toLongOrNull() ?: (length - 1), length - 1)
    }
    if (start > end || start >= length) return RangeAnswer.Unsatisfiable
    return RangeAnswer.Part(start, end)
  }

  private val MIME_TYPES = mapOf(
    "html" to "text/html", "htm" to "text/html", "js" to "text/javascript", "mjs" to "text/javascript",
    "css" to "text/css", "json" to "application/json", "svg" to "image/svg+xml", "png" to "image/png",
    "jpg" to "image/jpeg", "jpeg" to "image/jpeg", "gif" to "image/gif", "webp" to "image/webp",
    "mp3" to "audio/mpeg", "mp4" to "video/mp4", "webm" to "video/webm", "txt" to "text/plain",
    "woff" to "font/woff", "woff2" to "font/woff2", "ttf" to "font/ttf", "otf" to "font/otf",
  )

  /** The MIME type of a file by its extension, from the app's own list or else from `fallback`. */
  fun mimeType(fileName: String, fallback: (String) -> String? = { null }): String {
    val extension = fileName.substringAfterLast('.', "").lowercase()
    return MIME_TYPES[extension] ?: fallback(extension) ?: "application/octet-stream"
  }

  /** The headers that every response of the book's origin carries, so that the app's pages may read it. */
  val BOOK_ORIGIN_HEADERS = mapOf(
    "Access-Control-Allow-Origin" to ORIGIN,
    "Access-Control-Expose-Headers" to "Accept-Ranges, Content-Length, Content-Range",
  )
}
