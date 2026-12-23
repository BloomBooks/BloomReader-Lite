package expo.modules.apporigin

import expo.modules.apporigin.AppOrigin.RangeAnswer
import expo.modules.apporigin.AppOrigin.Route
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class AppOriginTest {
  @get:Rule
  val temp = TemporaryFolder()

  private val folders = AppOrigin.Folders(File("/cache/www"), File("/files/thumbs"), File("/cache/currentbook"))

  private fun route(url: String, inAppWebView: Boolean = true): Route {
    val match = Regex("""^([a-z]+):(?://([^/]*))?([^?#]*)""").find(url)!!
    val (scheme, host, path) = match.destructured
    return AppOrigin.route(scheme, host.ifEmpty { null }, path.ifEmpty { null }, inAppWebView, folders)
  }

  @Test
  fun theWebBundleAndBloomPlayerComeFromTheWebRoot() {
    assertEquals(
      Route.FromFolder(folders.webRoot, "index.html", forBookOrigin = false),
      route("https://appassets.androidplatform.net/www/index.html")
    )
    assertEquals(
      Route.FromFolder(folders.webRoot, "bloom-player/bloomplayer.htm", forBookOrigin = false),
      route("https://appassets.androidplatform.net/www/bloom-player/bloomplayer.htm")
    )
  }

  @Test
  fun thumbnailsComeFromTheThumbsFolder() {
    assertEquals(
      Route.FromFolder(folders.thumbs, "The Moon.png", forBookOrigin = false),
      route("https://appassets.androidplatform.net/thumbs/The Moon.png")
    )
  }

  @Test
  fun aBooksThumbnailThatIsNoPictureIsRefused() {
    for (name in listOf("1a2b.html", "1a2b.svg", "1a2b", "1a2b.png/x.htm")) {
      assertEquals(name, Route.Refused, route("https://appassets.androidplatform.net/thumbs/$name"))
    }
  }

  @Test
  fun bloomPlayersPageRunsScriptFilesOfTheAppAndTheBookAndNoneInTheHtml() {
    fun policy(url: String) = AppOrigin.headersFor(route(url) as Route.FromFolder)["Content-Security-Policy"]
    // Another spelling of the same file must not lose the policy.
    for (path in listOf("bloom-player/bloomplayer.htm", "x/../bloom-player/bloomplayer.htm", "/bloom-player/bloomplayer.htm")) {
      assertEquals(
        path,
        "script-src 'self' blob: https://book.appassets.androidplatform.net",
        policy("https://appassets.androidplatform.net/www/$path")
      )
    }
    // The book list's page has scripts of its own in its HTML, and an activity in a frame of its own runs its scripts.
    assertNull(policy("https://appassets.androidplatform.net/www/index.html"))
    assertNull(policy("https://book.appassets.androidplatform.net/activities/index.html"))
  }

  @Test
  fun theOpenBookComesFromItsOwnOrigin() {
    assertEquals(
      Route.FromFolder(folders.book, "activities/Unit 1/index.html", forBookOrigin = true),
      route("https://book.appassets.androidplatform.net/activities/Unit 1/index.html")
    )
  }

  @Test
  fun eachNameThatBloomPlayerAsksForGetsItsAndikaFont() {
    val expected = mapOf(
      "Andika New Basic" to "Andika-Regular.ttf",
      "Andika" to "Andika-Regular.ttf",
      "Andika New Basic Bold" to "Andika-Bold.ttf",
      "Andika Bold" to "Andika-Bold.ttf",
      "Andika New Basic Italic" to "Andika-Italic.ttf",
      "Andika Italic" to "Andika-Italic.ttf",
      "Andika New Basic Bold Italic" to "Andika-BoldItalic.ttf",
      "Andika Bold Italic" to "Andika-BoldItalic.ttf",
    )
    for ((name, file) in expected) {
      assertEquals(Route.Font(file), route("https://appassets.androidplatform.net/www/bloom-player/host/fonts/$name"))
    }
    assertEquals(Route.Refused, route("https://appassets.androidplatform.net/www/bloom-player/host/fonts/Comic Sans"))
  }

  @Test
  fun anyOtherPathOfTheAppOriginIsRefused() {
    assertEquals(Route.Refused, route("https://appassets.androidplatform.net/"))
    assertEquals(Route.Refused, route("https://appassets.androidplatform.net/data/shared_prefs/x.xml"))
  }

  @Test
  fun noOtherWebViewIsServedTheAppsOrigins() {
    assertEquals(Route.Refused, route("https://appassets.androidplatform.net/www/index.html", inAppWebView = false))
    assertEquals(Route.Refused, route("https://appassets.androidplatform.net/thumbs/Moon.png", inAppWebView = false))
    assertEquals(
      Route.Refused,
      route("https://appassets.androidplatform.net/www/bloom-player/host/fonts/Andika-Regular.ttf", inAppWebView = false)
    )
    assertEquals(Route.Refused, route("https://book.appassets.androidplatform.net/Moon.htm", inAppWebView = false))
  }

  @Test
  fun theAppWebViewMayMakeNoOtherRequest() {
    assertEquals(Route.Refused, route("https://example.org/tracker.png"))
    assertEquals(Route.Refused, route("http://example.org/script.js"))
    assertEquals(Route.Refused, route("file:///data/user/0/org.sil.bloom.reader.preview/shared_prefs/x.xml"))
    assertEquals(Route.Refused, route("file:///android_asset/x"))
    assertEquals(Route.Refused, route("content://com.android.externalstorage.documents/document/x"))
    assertEquals(Route.Refused, route("https://otherbook.appassets.androidplatform.net/x"))
  }

  @Test
  fun pagesMayStillUseDataAndBlobUrls() {
    assertEquals(Route.PassThrough, route("data:image/png;base64,AAAA"))
    assertEquals(Route.PassThrough, route("blob:https://appassets.androidplatform.net/1234"))
    assertEquals(Route.PassThrough, route("about:blank"))
  }

  @Test
  fun bloomLibrarysWebViewMayMakeAnyOtherRequest() {
    assertEquals(Route.PassThrough, route("https://alpha.bloomlibrary.org/app-hosted-v1/langs", inAppWebView = false))
    assertEquals(Route.PassThrough, route("https://example.org/x.png", inAppWebView = false))
  }

  @Test
  fun aFileInTheFolderIsFound() {
    val folder = temp.newFolder("currentbook")
    File(folder, "audio").mkdir()
    File(folder, "audio/a b.mp3").writeText("x")
    assertEquals(File(folder, "audio/a b.mp3").canonicalFile, AppOrigin.fileIn(folder, "audio/a b.mp3"))
  }

  @Test
  fun noPathLeadsOutOfTheFolder() {
    val folder = temp.newFolder("currentbook")
    File(folder, "book.htm").writeText("x")
    temp.newFile("secret.txt").writeText("x")
    temp.newFolder("currentbook2")
    File(temp.root, "currentbook2/x.htm").writeText("x")
    assertNull(AppOrigin.fileIn(folder, "../secret.txt"))
    assertNull(AppOrigin.fileIn(folder, "audio/../../secret.txt"))
    // A folder whose name starts with the folder's.
    assertNull(AppOrigin.fileIn(folder, "../currentbook2/x.htm"))
    assertNull(AppOrigin.fileIn(folder, ""))
    assertNull(AppOrigin.fileIn(folder, "missing.htm"))
    // A folder is not a file.
    File(folder, "audio").mkdir()
    assertNull(AppOrigin.fileIn(folder, "audio"))
  }

  @Test
  fun rangeRequestsGetThePartAskedFor() {
    assertEquals(RangeAnswer.Whole, AppOrigin.rangeOf(null, 100))
    assertEquals(RangeAnswer.Part(0, 99), AppOrigin.rangeOf("bytes=0-", 100))
    assertEquals(RangeAnswer.Part(10, 19), AppOrigin.rangeOf("bytes=10-19", 100))
    assertEquals(RangeAnswer.Part(50, 99), AppOrigin.rangeOf("bytes=50-500", 100))
    // The last 30 bytes.
    assertEquals(RangeAnswer.Part(70, 99), AppOrigin.rangeOf("bytes=-30", 100))
    assertEquals(RangeAnswer.Part(0, 99), AppOrigin.rangeOf("bytes=-300", 100))
    assertEquals(RangeAnswer.Part(10, 19), AppOrigin.rangeOf(" bytes=10-19 ", 100))
  }

  @Test
  fun aRangeThatTheFileLacksCannotBeSatisfied() {
    assertEquals(RangeAnswer.Unsatisfiable, AppOrigin.rangeOf("bytes=100-", 100))
    assertEquals(RangeAnswer.Unsatisfiable, AppOrigin.rangeOf("bytes=20-10", 100))
    assertEquals(RangeAnswer.Unsatisfiable, AppOrigin.rangeOf("bytes=-0", 100))
    assertEquals(RangeAnswer.Unsatisfiable, AppOrigin.rangeOf("bytes=0-", 0))
  }

  @Test
  fun aRangeHeaderOfAnotherFormGetsTheWholeFile() {
    assertEquals(RangeAnswer.Whole, AppOrigin.rangeOf("bytes=0-1,5-6", 100))
    assertEquals(RangeAnswer.Whole, AppOrigin.rangeOf("items=0-1", 100))
    assertEquals(RangeAnswer.Whole, AppOrigin.rangeOf("bytes=-", 100))
  }

  @Test
  fun mimeTypesComeFromTheExtension() {
    assertEquals("text/html", AppOrigin.mimeType("The Moon.htm"))
    assertEquals("audio/mpeg", AppOrigin.mimeType("a.MP3"))
    assertEquals("application/wasm", AppOrigin.mimeType("x.wasm") { if (it == "wasm") "application/wasm" else null })
    assertEquals("application/octet-stream", AppOrigin.mimeType("noextension"))
  }
}
