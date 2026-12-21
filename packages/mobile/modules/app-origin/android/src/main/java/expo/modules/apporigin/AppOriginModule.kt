package expo.modules.apporigin

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader
import com.reactnativecommunity.webview.RNCWebViewClient
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.InputStream

/**
 * SPIKE (BL-17544): serves the app's pages from an app origin instead of file://.
 *
 * Every request that the app's WebView makes to https://appassets.androidplatform.net goes to this module, which
 * answers it from one of four places and nothing else:
 * - /www/bloom-player/host/fonts/<name>: the Andika fonts in the APK's assets, under each name that Bloom Player asks
 *   for (as the existing Bloom Reader's ReaderWebViewClient does)
 * - /www/: the web bundle and Bloom Player (the cache's www folder)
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

    private fun font(context: Context, path: String): WebResourceResponse? {
      val file = FONT_FILES[Uri.decode(path)] ?: return null
      val stream: InputStream = context.assets.open("fonts/Andika/$file")
      return WebResourceResponse("font/ttf", null, stream)
    }

    private fun notFound(): WebResourceResponse =
      WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), null)
  }
}
