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
 * - /book/: the open book (the cache's currentbook folder)
 * - /thumbs/: the books' thumbnails (the documents folder's thumbs folder)
 * Any other path on the origin gets a 404, so it never reaches the network. Requests to other hosts are left to the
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
        .addPathHandler("/book/", WebViewAssetLoader.InternalStoragePathHandler(context, File(context.cacheDir, "currentbook")))
        .addPathHandler("/thumbs/", WebViewAssetLoader.InternalStoragePathHandler(context, File(context.filesDir, "thumbs")))
        .build()
      RNCWebViewClient.setRequestInterceptor { _, request ->
        val url = request.url
        if (url.host != HOST) {
          null
        } else {
          loader.shouldInterceptRequest(url) ?: notFound()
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
      "mp3" to "audio/mpeg", "mp4" to "video/mp4", "woff" to "font/woff", "woff2" to "font/woff2",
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

    private fun font(context: Context, path: String): WebResourceResponse? {
      val file = FONT_FILES[Uri.decode(path)] ?: return null
      val stream: InputStream = context.assets.open("fonts/Andika/$file")
      return WebResourceResponse("font/ttf", null, stream)
    }

    private fun notFound(): WebResourceResponse =
      WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), null)
  }
}
