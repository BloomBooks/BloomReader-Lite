package expo.modules.bloomreaderandroid

import java.io.File
import java.io.IOException
import java.util.zip.CRC32
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class ZipEntriesTest {
  @get:Rule val folder = TemporaryFolder()

  private fun book(name: String = "My Book %20 বই.bloompub"): File {
    val file = File(folder.root, name)
    ZipOutputStream(file.outputStream()).use { zip ->
      zip.putNextEntry(ZipEntry("audio/"))
      for ((entry, text) in listOf(
        "বই.htm" to "<html>".repeat(5000), "meta.json" to """{"title":"বই"}""", "audio/a.mp3" to "sound", "thumbnail.png" to "picture"
      )) {
        zip.putNextEntry(ZipEntry(entry))
        zip.write(text.toByteArray())
      }
    }
    return file
  }

  @Test
  fun namesGivesTheFilesAndNotTheFolders() {
    assertEquals(listOf("বই.htm", "meta.json", "audio/a.mp3", "thumbnail.png"), ZipEntries.names(book()))
  }

  @Test
  fun textIsReadAsUtf8AndIsNullForAnEntryThatIsNotThere() {
    assertEquals("""{"title":"বই"}""", ZipEntries.text(book(), "meta.json"))
    assertNull(ZipEntries.text(book(), "version.txt"))
  }

  @Test
  fun saveReplacesAFileAndLeavesNoOther() {
    val target = File(folder.newFolder("thumbs"), "a.png").apply { writeText("old") }
    ZipEntries.save(book(), "thumbnail.png", target)
    assertEquals("picture", target.readText())
    assertEquals(listOf("a.png"), target.parentFile!!.list()!!.toList())
  }

  @Test
  fun saveOfAnEntryThatIsNotThereKeepsTheFile() {
    val target = File(folder.newFolder("thumbs"), "a.png").apply { writeText("old") }
    assertThrows(IOException::class.java) { ZipEntries.save(book(), "thumbnail.jpg", target) }
    assertEquals("old", target.readText())
  }

  @Test
  fun checkAcceptsAWholeBook() {
    ZipEntries.check(book())
  }

  @Test
  fun checkRefusesABookCutShort() {
    val file = book()
    file.writeBytes(file.readBytes().let { it.copyOf(it.size / 2) })
    assertThrows(IOException::class.java) { ZipEntries.check(file) }
  }

  @Test
  fun checkRefusesABookWithADamagedEntryWhoseListIsWhole() {
    val file = book()
    val bytes = file.readBytes()
    // Inside the first entry's compressed text.
    for (i in 60 until 90) bytes[i] = 0xFF.toByte()
    file.writeBytes(bytes)
    assertEquals(4, ZipEntries.names(file).size)
    assertThrows(IOException::class.java) { ZipEntries.check(file) }
  }

  @Test
  fun checkRefusesABookWithAChangedByteInAnEntryThatIsNotCompressed() {
    val picture = "picture".toByteArray()
    val file = File(folder.root, "stored.bloompub")
    ZipOutputStream(file.outputStream()).use { zip ->
      val entry = ZipEntry("page.jpg").apply {
        method = ZipEntry.STORED
        size = picture.size.toLong()
        crc = CRC32().apply { update(picture) }.value
      }
      zip.putNextEntry(entry)
      zip.write(picture)
    }
    ZipEntries.check(file)
    val bytes = file.readBytes()
    // The first byte of the picture, which follows the entry's 30-byte header and its name.
    bytes[30 + "page.jpg".length] = 'P'.code.toByte()
    file.writeBytes(bytes)
    assertEquals("Picture", ZipEntries.text(file, "page.jpg"))
    assertThrows(IOException::class.java) { ZipEntries.check(file) }
  }
}
