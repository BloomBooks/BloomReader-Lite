package expo.modules.apporigin

import java.io.File

/**
 * What the app's origins serve, and which requests of the app's WebView it refuses. This file uses nothing from
 * Android, so that its unit tests run on the JVM; AppOriginModule turns its answers into WebView responses.
 *
 * - `https://appassets.androidplatform.net/www/`: the web bundle and Bloom Player (the cache's `www` folder, which the
 *   app fills as it starts). Under `www/bloom-player/host/fonts/`, the Andika fonts by the names that Bloom Player asks
 *   for, as the existing Bloom Reader's ReaderWebViewClient serves them.
 * - `https://appassets.androidplatform.net/thumbs/`: the books' thumbnails.
 * - `https://book.appassets.androidplatform.net/`: the open book (the cache's `currentbook` folder, into which
 *   OpenBook extracts its files). It is an origin of its own, so that a script in a book's frame, such as a widget's,
 *   cannot reach the book list or the bridge's script. A script file that Bloom Player runs in its own page for an activity can reach both.
 *
 * `appassets.androidplatform.net` is the domain that Google keeps for WebViewAssetLoader, so it never reaches a real
 * server. Only the app's WebView is served from them, and any other path on either host is refused. In the app's WebView, a request for anything else, such as a web
 * page's images or a `file://` URL, is refused as the existing Bloom Reader refuses the reader's requests for files
 * outside the book and Bloom Player; Bloom Library's WebView may make any request.
 */
object AppOrigin {
  const val HOST = "appassets.androidplatform.net"
  const val ORIGIN = "https://$HOST"
  const val BOOK_HOST = "book.$HOST"
  const val BOOK_ORIGIN = "https://$BOOK_HOST"

  /** The `nativeID` of the WebView that shows the book list and Bloom Player (WebviewHost.tsx). */
  const val APP_WEBVIEW_ID = "bloom-reader-app"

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

  /** Schemes that a page uses without a request to any server or file, which the WebView handles itself. */
  private val LOCAL_SCHEMES = setOf("data", "blob", "about")

  /** The pictures that a thumbnail may be. */
  private val PICTURE = Regex(""".*\.(?:png|jpe?g|gif|webp|bmp)""", RegexOption.IGNORE_CASE)

  /** The folders that the origins serve. */
  data class Folders(val webRoot: File, val thumbs: File, val book: File)

  sealed interface Route {
    /** A file in a folder, by its path below the folder, which may climb out of it (see [fileIn]). */
    data class FromFolder(val folder: File, val relativePath: String, val forBookOrigin: Boolean) : Route

    /** An Andika font, by its file in the module's assets. */
    data class Font(val fileName: String) : Route

    /** Answered with 403, as the existing Bloom Reader answers a request for a file not in the book. */
    data object Refused : Route

    /** Left to the WebView. */
    data object PassThrough : Route
  }

  /**
   * Where a request is answered from.
   * @param path The URL's path, decoded, as android.net.Uri's getPath gives it.
   * @param inAppWebView Whether the request comes from the WebView that shows the book list and Bloom Player.
   */
  fun route(scheme: String?, host: String?, path: String?, inAppWebView: Boolean, folders: Folders): Route {
    val p = path ?: ""
    val ours = scheme == "https" && (host == HOST || host == BOOK_HOST)
    // Another WebView goes where it asks, but the app's origins serve only the app's WebView.
    if (!inAppWebView) return if (ours) Route.Refused else Route.PassThrough
    if (ours && host == BOOK_HOST) return Route.FromFolder(folders.book, p.removePrefix("/"), forBookOrigin = true)
    if (ours) {
      if (p.startsWith(FONTS_PATH)) {
        val file = FONT_FILES[p.removePrefix(FONTS_PATH)]
        return if (file != null) Route.Font(file) else Route.Refused
      }
      if (p.startsWith("/www/")) return Route.FromFolder(folders.webRoot, p.removePrefix("/www/"), false)
      // A book names its thumbnail, so only a picture is served: a page here would run as one of the app's own.
      if (p.startsWith("/thumbs/") && PICTURE.matches(p)) {
        return Route.FromFolder(folders.thumbs, p.removePrefix("/thumbs/"), false)
      }
      return Route.Refused
    }
    return if (scheme in LOCAL_SCHEMES) Route.PassThrough else Route.Refused
  }

  /** The file at `relativePath` in the folder, or null when there is no such file or `pathIn` gives none. */
  fun fileIn(folder: File, relativePath: String): File? = pathIn(folder, relativePath)?.takeIf { it.isFile }

  /**
   * The canonical path of `relativePath` in the folder, whether or not a file is there, or null when it leads out of the
   * folder, such as with "..", which a URL can carry encoded as `..%2F`.
   */
  fun pathIn(folder: File, relativePath: String): File? {
    val root = folder.canonicalFile
    return File(root, relativePath).canonicalFile.takeIf { it.path.startsWith(root.path + File.separator) }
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

  /**
   * Bloom Player puts a book's HTML into its own page, which has the origin of the book list. With this policy that page
   * runs no script that is written in the HTML, such as an `onerror`. It does run script files: the app's own, and those
   * of the book, because a book can bring a file for an activity of its own, which Bloom Player imports through a
   * `blob:` script. Such a file has the rights of the book list. An activity that has a frame of its own runs there, on
   * the book's origin. The desktop's appScheme.ts has the same policy.
   */
  private val PAGE_HEADERS = mapOf("Content-Security-Policy" to "script-src 'self' blob: $BOOK_ORIGIN")

  /**
   * The headers that the answer for a file carries, besides those about its content. The book list's page goes without
   * the policy, because it has scripts in its HTML; it shows no HTML of a book. Every other
   * file of the app's origin gets it, so that a book cannot show Bloom Player without it by spelling its URL in another way.
   */
  fun headersFor(route: Route.FromFolder): Map<String, String> = when {
    route.forBookOrigin -> BOOK_ORIGIN_HEADERS
    route.relativePath == "index.html" -> emptyMap()
    else -> PAGE_HEADERS
  }

  /** The headers that every response of the book's origin carries, so that the app's pages may read it. */
  val BOOK_ORIGIN_HEADERS = mapOf(
    "Access-Control-Allow-Origin" to ORIGIN,
    "Access-Control-Expose-Headers" to "Accept-Ranges, Content-Length, Content-Range",
  )
}
