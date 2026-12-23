package expo.modules.apporigin

import java.io.File
import java.io.IOException
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.zip.CRC32
import java.util.zip.ZipEntry
import java.util.zip.ZipException
import java.util.zip.ZipOutputStream
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class OpenBookTest {
  @get:Rule val temp = TemporaryFolder()

  private val book = OpenBook()
  private lateinit var root: File
  private lateinit var opening: File

  @Before
  fun makeFolders() {
    root = File(temp.root, "currentbook")
    opening = File(root, "1")
  }

  @After fun close() = book.close()

  /** Opens a book of these files, by name. */
  private fun open(vararg files: Pair<String, String>, name: String = "Book.bloompub", folder: File = opening): List<String> {
    val zipFile = File(temp.root, name)
    ZipOutputStream(zipFile.outputStream()).use { zip ->
      for ((entry, text) in files) {
        zip.putNextEntry(ZipEntry(entry))
        zip.write(text.toByteArray())
      }
    }
    return book.open(zipFile, folder)
  }

  /** The text that the WebView gets for a path under the book's origin, or null when it gets no file. */
  private fun served(path: String): String? {
    AppOrigin.pathIn(root, path)?.let(book::extract)
    return AppOrigin.fileIn(root, path)?.readText()
  }

  private fun filesOnDisk() = root.walkTopDown().filter { it.isFile }.map { it.relativeTo(root).invariantSeparatorsPath }.toList()

  @Test
  fun aFileIsExtractedWhenItIsAskedForAndNoOtherIs() {
    assertEquals(listOf("বই.htm", "audio/a b.mp3"), open("বই.htm" to "page", "audio/" to "", "audio/a b.mp3" to "sound"))
    assertTrue(filesOnDisk().isEmpty())
    assertEquals("sound", served("1/audio/a b.mp3"))
    assertEquals(listOf("1/audio/a b.mp3"), filesOnDisk())
    // From the disk, as a video's later requests are.
    assertEquals("sound", served("1/audio/a b.mp3"))
    assertEquals("page", served("1/audio/../বই.htm"))
    assertNull(served("1/audio"))
    assertNull(served("1/none.png"))
  }

  @Test
  fun requestsForOneFileAtTheSameTimeEachGetAllOfIt() {
    val video = "0123456789".repeat(500_000)
    open("video.mp4" to video)
    val pool = Executors.newFixedThreadPool(8)
    try {
      val answers = pool.invokeAll(List(8) { Callable { served("1/video.mp4") } }).map { it.get() }
      assertTrue(answers.all { it == video })
    } finally {
      pool.shutdown()
    }
    assertEquals(listOf("1/video.mp4"), filesOnDisk())
  }

  @Test
  fun aBooksFilesAreNotServedFromTheFolderOfAnotherOpening() {
    open("a.png" to "moon")
    open("a.png" to "owl", name = "Owl.bloompub", folder = File(root, "2"))
    assertNull(served("1/a.png"))
    assertEquals("owl", served("2/a.png"))
  }

  @Test
  fun aClosedBookGivesNoFileThatWasNotExtracted() {
    open("a.png" to "a", "b.png" to "b")
    assertEquals("a", served("1/a.png"))
    book.close()
    assertEquals("a", served("1/a.png"))
    assertNull(served("1/b.png"))
  }

  @Test
  fun aFileThatIsReplacedWhileTheBookIsOpenLeavesTheOpenBookAsItWas() {
    open("a.png" to "old")
    val newVersion = File(temp.root, "new")
    ZipOutputStream(newVersion.outputStream()).use { it.putNextEntry(ZipEntry("a.png")); it.write("new".toByteArray()) }
    // Windows does not rename over an open file. Android and Linux do, as when a download takes the place of a book.
    org.junit.Assume.assumeTrue(newVersion.renameTo(File(temp.root, "Book.bloompub")))
    assertEquals("old", served("1/a.png"))
  }

  @Test
  fun noNameInAZipLeadsOutOfTheBooksFolder() {
    // Android 14 refuses such a zip as it opens it.
    try {
      open("../../secret.txt" to "x", "../2/a.txt" to "x")
    } catch (e: ZipException) {
      return
    }
    assertNull(served("1/../../secret.txt"))
    assertNull(served("2/a.txt"))
    assertTrue(filesOnDisk().isEmpty())
  }

  @Test
  fun aDamagedFileIsNotServedAndLeavesNothingBehind() {
    val zipFile = File(temp.root, "Damaged.bloompub")
    ZipOutputStream(zipFile.outputStream()).use { zip ->
      zip.putNextEntry(ZipEntry("a.png").apply {
        method = ZipEntry.STORED
        size = 7
        crc = CRC32().apply { update("picture".toByteArray()) }.value
      })
      zip.write("picture".toByteArray())
    }
    val bytes = zipFile.readBytes()
    bytes[30 + "a.png".length] = 'P'.code.toByte()
    zipFile.writeBytes(bytes)
    book.open(zipFile, opening)
    assertThrows(IOException::class.java) { served("1/a.png") }
    assertTrue(filesOnDisk().isEmpty())
  }
}
