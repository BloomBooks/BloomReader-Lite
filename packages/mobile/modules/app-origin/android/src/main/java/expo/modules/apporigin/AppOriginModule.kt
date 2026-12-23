package expo.modules.apporigin

import android.content.Context
import android.net.Uri
import android.util.Log
import android.view.View
import android.webkit.ConsoleMessage
import android.webkit.MimeTypeMap
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import com.reactnativecommunity.webview.RNCWebChromeClient
import com.reactnativecommunity.webview.RNCWebViewClient
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileInputStream
import java.io.InputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Serves the app's pages, the thumbnails and the open book from origins that the app owns (see AppOrigin, which holds
 * the rules), through the request hook that the app's patch adds to react-native-webview. It also reads the books' zips
 * (see ZipEntries and OpenBook), because it extracts the open book's files as it serves them. And it passes on each
 * console error of the app's WebView, from any frame, as the event `onConsoleError`, because react-native-webview
 * reaches only a page's main frame, and a book's activities run in frames of their own.
 */
class AppOriginModule : Module() {
  private val openBook = OpenBook()

  override fun definition() = ModuleDefinition {
    Name("AppOrigin")

    Events("onConsoleError")

    // Starts serving the origins from the three folders, given as file:// URLs, and gives the origin of the app's pages.
    Function("install") { webRoot: String, thumbs: String, book: String ->
      val context = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
      val folders = AppOrigin.Folders(fileOf(webRoot), fileOf(thumbs), fileOf(book))
      RNCWebViewClient.setRequestInterceptor { webView, request -> respond(context, webView, request, folders) }
      RNCWebChromeClient.setConsoleListener { webView, message ->
        if (message.messageLevel() == ConsoleMessage.MessageLevel.ERROR && isAppWebView(webView)) {
          sendEvent(
            "onConsoleError",
            mapOf("message" to message.message(), "line" to message.lineNumber(), "source" to message.sourceId())
          )
        }
      }
      AppOrigin.ORIGIN
    }

    // Reading a book's zip file at a file:// URI without unpacking it (see ZipEntries): the names of its files, a check
    // that every entry can be read, the text of one entry, and one entry saved as a file.
    // They run on the IO dispatcher, because every module's other async functions wait for one that runs on Expo's own
    // thread, and a large book takes seconds to check.
    AsyncFunction("zipEntryNames") Coroutine { fileUri: String -> withContext(Dispatchers.IO) { ZipEntries.names(fileOf(fileUri)) } }
    AsyncFunction("checkZip") Coroutine { fileUri: String -> withContext(Dispatchers.IO) { ZipEntries.check(fileOf(fileUri)) } }
    AsyncFunction("zipEntryText") Coroutine { fileUri: String, entryName: String ->
      withContext(Dispatchers.IO) { ZipEntries.text(fileOf(fileUri), entryName) }
    }
    AsyncFunction("saveZipEntry") Coroutine { fileUri: String, entryName: String, toFileUri: String ->
      withContext(Dispatchers.IO) { ZipEntries.save(fileOf(fileUri), entryName, fileOf(toFileUri)) }
    }

    // Opens the book whose files the book's origin then serves, extracted into a folder as the WebView asks for them,
    // and gives their names; and closes it (see OpenBook).
    AsyncFunction("openBook") Coroutine { fileUri: String, folderUri: String ->
      withContext(Dispatchers.IO) { openBook.open(fileOf(fileUri), fileOf(folderUri)) }
    }
    AsyncFunction("closeBook") Coroutine { -> withContext(Dispatchers.IO) { openBook.close() } }

    OnDestroy {
      openBook.close()
      RNCWebViewClient.setRequestInterceptor(null)
      RNCWebChromeClient.setConsoleListener(null)
    }
  }

  private fun fileOf(url: String): File = File(Uri.parse(url).path ?: throw IllegalArgumentException("Not a file URL: $url"))

  // WebviewHost gives the app's WebView this nativeID, which React Native keeps as a tag on the view that holds it.
  private fun isAppWebView(webView: WebView): Boolean =
    (webView.parent as? View)?.getTag(com.facebook.react.R.id.view_tag_native_id) == AppOrigin.APP_WEBVIEW_ID

  private fun respond(
    context: Context,
    webView: WebView,
    request: WebResourceRequest,
    folders: AppOrigin.Folders
  ): WebResourceResponse? {
    val url = request.url
    val route = AppOrigin.route(url.scheme, url.host, url.path, isAppWebView(webView), folders)
    // This runs on the WebView's own thread, where an exception would end the app: a file can go between the check that
    // it exists and its opening, as when another book opens while this one's media loads.
    return try {
      when (route) {
        AppOrigin.Route.PassThrough -> null
        AppOrigin.Route.Refused -> refused()
        is AppOrigin.Route.Font ->
          WebResourceResponse("font/ttf", "utf-8", 200, "OK", emptyMap(), context.assets.open("fonts/Andika/${route.fileName}"))
        is AppOrigin.Route.FromFolder -> fileResponse(route, request.requestHeaders)
      }
    } catch (e: Exception) {
      Log.w("AppOrigin", "Could not answer $url", e)
      notFound(route is AppOrigin.Route.FromFolder && route.forBookOrigin)
    }
  }

  private fun fileResponse(route: AppOrigin.Route.FromFolder, requestHeaders: Map<String, String>): WebResourceResponse {
    val extraHeaders = AppOrigin.headersFor(route)
    val file = AppOrigin.fileIn(route.folder, route.relativePath) { if (route.forBookOrigin) openBook.extract(it) }
      ?: return notFound(route.forBookOrigin)
    val length = file.length()
    val mime = AppOrigin.mimeType(file.name) { MimeTypeMap.getSingleton().getMimeTypeFromExtension(it) }
    val rangeHeader = requestHeaders.entries.firstOrNull { it.key.equals("Range", ignoreCase = true) }?.value
    return when (val range = AppOrigin.rangeOf(rangeHeader, length)) {
      AppOrigin.RangeAnswer.Whole -> WebResourceResponse(
        mime, null, 200, "OK",
        extraHeaders + mapOf("Accept-Ranges" to "bytes", "Content-Length" to length.toString()),
        FileInputStream(file)
      )
      is AppOrigin.RangeAnswer.Part -> {
        val stream = FileInputStream(file)
        stream.channel.position(range.start)
        val partLength = range.end - range.start + 1
        WebResourceResponse(
          mime, null, 206, "Partial Content",
          extraHeaders + mapOf(
            "Accept-Ranges" to "bytes",
            "Content-Range" to "bytes ${range.start}-${range.end}/$length",
            "Content-Length" to partLength.toString(),
          ),
          BoundedInputStream(stream, partLength)
        )
      }
      AppOrigin.RangeAnswer.Unsatisfiable -> WebResourceResponse(
        mime, null, 416, "Range Not Satisfiable", extraHeaders + mapOf("Content-Range" to "bytes */$length"), empty()
      )
    }
  }

  // As the existing Bloom Reader answers a request for a file outside the book and Bloom Player.
  private fun refused() = WebResourceResponse("text", "utf-8", 403, "request for file not part of book", emptyMap(), empty())

  // Like every answer of the book's origin, a 404 from it carries BOOK_ORIGIN_HEADERS.
  private fun notFound(forBookOrigin: Boolean) = WebResourceResponse(
    "text/plain", "utf-8", 404, "Not Found", if (forBookOrigin) AppOrigin.BOOK_ORIGIN_HEADERS else emptyMap(), empty()
  )

  private fun empty(): InputStream = ByteArrayInputStream(ByteArray(0))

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
}
