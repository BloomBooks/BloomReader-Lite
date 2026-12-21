package expo.modules.apporigin

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader
import com.reactnativecommunity.webview.RNCWebViewClient
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import android.webkit.MimeTypeMap
import java.io.File
import java.io.FileInputStream
import java.io.IOException
import java.io.InputStream

/**
 * SPIKE (BL-17544): serves the app's pages from an app origin instead of file://.
 *
 * Every request that the app's WebView makes to https://appassets.androidplatform.net goes to this module, which
 * answers it from one of four places and nothing else:
 * - /www/bloom-player/host/fonts/<name>: the Andika fonts in the APK's assets, under each name that Bloom Player asks
 *   for (as the existing Bloom Reader's ReaderWebViewClient does)
 * - /www/: the web bundle and Bloom Player, from the APK's assets (www/, which build.gradle copies from
 *   packages/web/dist), or else from the cache's www folder that StartupTasks fills
 * - /thumbs/: the books' thumbnails (the documents folder's thumbs folder)
 * The open book (the cache's currentbook folder) comes from an origin of its own, https://book.appassets.androidplatform.net,
 * so that a book's script (an activity's iframe) cannot reach the app's pages or the bridge script in them. Its
 * responses allow the app origin to read them (CORS), and answer Range requests, so audio and video can seek.
 * Any other path on either origin gets a 404, so it never reaches the network. Requests to other hosts are left to the
 * WebView.
 */
class AppOriginModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AppOrigin")

    // Installs the interceptor; returns the origin the app's pages are served from.
    Function("install") {
      val context = appContext.reactContext ?: throw IllegalStateException("No React context")
      install(context.applicationContext)
      ORIGIN
    }

    // Whether the APK holds the web bundle and Bloom Player, so the app need not copy them at startup.
    Function("hasBundledWeb") {
      val context = appContext.reactContext ?: throw IllegalStateException("No React context")
      hasBundledWeb(context)
    }
  }

  companion object {
    const val HOST = "appassets.androidplatform.net"
    const val ORIGIN = "https://$HOST"
    const val BOOK_HOST = "book.$HOST"

    private val FONT_FILES = mapOf(
      "Andika New Basic" to "Andika-Regular.ttf",
      "Andika" to "Andika-Regular.ttf",
      "Andika New Basic Bold" to "Andika-Bold.ttf",
      "Andika Bold" to "Andika-Bold.ttf",
      "Andika New Basic Italic" to "Andika-Italic.ttf",
      "Andika Italic" to "Andika-Italic.ttf",
      "Andika New Basic Bold Italic" to "Andika-BoldItalic.ttf",
      "Andika Bold Italic" to "Andika-BoldItalic.ttf",
    )

    fun install(context: Context) {
      val loader = WebViewAssetLoader.Builder()
        .setDomain(HOST)
        .addPathHandler("/www/bloom-player/host/fonts/") { path -> font(context, path) }
        .addPathHandler("/www/") { path -> bundledWeb(context, path) }
        .addPathHandler("/www/", WebViewAssetLoader.InternalStoragePathHandler(context, File(context.cacheDir, "www")))
        .addPathHandler("/thumbs/", WebViewAssetLoader.InternalStoragePathHandler(context, File(context.filesDir, "thumbs")))
        .build()
      val bookFolder = File(context.cacheDir, "currentbook")
      RNCWebViewClient.setRequestInterceptor { _, request ->
        val url = request.url
        when {
          url.scheme != "https" -> null
          url.host == BOOK_HOST -> bookFile(bookFolder, (url.path ?: "").removePrefix("/"), request.requestHeaders)
          url.host == HOST -> loader.shouldInterceptRequest(url) ?: notFound()
          else -> null
        }
      }
    }

    fun hasBundledWeb(context: Context): Boolean =
      try {
        context.assets.open("www/index.html").close()
        true
      } catch (e: IOException) {
        false
      }

    private val MIME_TYPES = mapOf(
      "html" to "text/html", "htm" to "text/html", "js" to "text/javascript", "mjs" to "text/javascript",
      "css" to "text/css", "json" to "application/json", "svg" to "image/svg+xml", "png" to "image/png",
      "jpg" to "image/jpeg", "jpeg" to "image/jpeg", "gif" to "image/gif", "webp" to "image/webp",
      "mp3" to "audio/mpeg", "mp4" to "video/mp4", "webm" to "video/webm", "txt" to "text/plain", "woff" to "font/woff", "woff2" to "font/woff2",
      "ttf" to "font/ttf", "otf" to "font/otf",
    )

    private fun mimeType(path: String): String {
      val extension = path.substringAfterLast('.', "").lowercase()
      return MIME_TYPES[extension]
        ?: MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension)
        ?: "application/octet-stream"
    }

    private fun bundledWeb(context: Context, path: String): WebResourceResponse? {
      // The loader decodes the path but does not resolve ".." (encoded as %2F..%2F it survives the WebView's own
      // normalizing), and AssetManager does not refuse it either.
      if (path.split('/').any { it == ".." }) return null
      return try {
        WebResourceResponse(mimeType(path), null, context.assets.open("www/$path"))
      } catch (e: IOException) {
        null
      }
    }

    private val RANGE = Regex("""bytes=(\d*)-(\d*)""")

    /**
     * A file of the open book. WebViewAssetLoader's handlers see only the path, so they cannot answer a Range request,
     * and without one the WebView cannot seek in audio or video. This answers it with 206 and the part asked for.
     * @param relativePath The decoded path under /book/, which may hold ".." (for example from "..%2F").
     */
    private fun bookFile(folder: File, relativePath: String, headers: Map<String, String>): WebResourceResponse {
      val response = bookFileResponse(folder, relativePath, headers)
      response.responseHeaders = (response.responseHeaders ?: emptyMap()) + ("Access-Control-Allow-Origin" to ORIGIN)
      return response
    }

    private fun bookFileResponse(folder: File, relativePath: String, headers: Map<String, String>): WebResourceResponse {
      val root = folder.canonicalFile
      val file = File(root, relativePath).canonicalFile
      if (!file.path.startsWith(root.path + File.separator) || !file.isFile) return notFound()
      val length = file.length()
      val mime = mimeType(file.name)
      val rangeHeader = headers.entries.firstOrNull { it.key.equals("Range", ignoreCase = true) }?.value
      val match = rangeHeader?.let { RANGE.matchEntire(it.trim()) }
      if (match == null) {
        return WebResourceResponse(mime, null, 200, "OK",
          mapOf("Accept-Ranges" to "bytes", "Content-Length" to length.toString()), FileInputStream(file))
      }
      val (first, last) = match.destructured
      val start: Long
      val end: Long
      if (first.isEmpty()) {
        start = maxOf(0L, length - (last.toLongOrNull() ?: 0L))
        end = length - 1
      } else {
        start = first.toLong()
        end = minOf(last.toLongOrNull() ?: (length - 1), length - 1)
      }
      if (start > end || start >= length) {
        return WebResourceResponse(mime, null, 416, "Range Not Satisfiable",
          mapOf("Content-Range" to "bytes */$length"), null)
      }
      val stream = FileInputStream(file)
      stream.channel.position(start)
      return WebResourceResponse(mime, null, 206, "Partial Content",
        mapOf(
          "Accept-Ranges" to "bytes",
          "Content-Range" to "bytes $start-$end/$length",
          "Content-Length" to (end - start + 1).toString(),
        ),
        BoundedInputStream(stream, end - start + 1))
    }

    /** Reads at most `remaining` bytes of `inner`. */
    private class BoundedInputStream(private val inner: InputStream, private var remaining: Long) : InputStream() {
      override fun read(): Int {
        if (remaining <= 0) return -1
        val b = inner.read()
        if (b >= 0) remaining--
        return b
      }

      override fun read(buffer: ByteArray, offset: Int, count: Int): Int {
        if (remaining <= 0) return -1
        val n = inner.read(buffer, offset, minOf(count.toLong(), remaining).toInt())
        if (n > 0) remaining -= n
        return n
      }

      override fun close() = inner.close()
    }

    private fun font(context: Context, path: String): WebResourceResponse? {
      val file = FONT_FILES[Uri.decode(path)] ?: return null
      val stream: InputStream = context.assets.open("fonts/Andika/$file")
      return WebResourceResponse("font/ttf", null, stream)
    }

    private fun notFound(): WebResourceResponse =
      WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), null)
  }
}
