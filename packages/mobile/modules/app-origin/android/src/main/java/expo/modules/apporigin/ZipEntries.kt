package expo.modules.apporigin

import java.io.File
import java.io.IOException
import java.util.zip.CRC32
import java.util.zip.ZipEntry
import java.util.zip.ZipFile

/** Reads a book's zip file entry by entry, without unpacking the book. */
object ZipEntries {
  /** The names of the files in the zip, folders left out. A file in a folder has the folder's name before a "/". */
  fun names(zipFile: File): List<String> = ZipFile(zipFile).use { names(it) }

  fun names(zip: ZipFile): List<String> =
    zip.entries().asSequence().filter { !it.isDirectory }.map { it.name }.toList()

  /**
   * Throws unless every entry can be read to its end and is what was zipped, so that a damaged book is found before it
   * takes the place of a good one. The existing Bloom Reader compares only the sizes (IOUtilities.isValidZipFile).
   */
  fun check(zipFile: File) {
    ZipFile(zipFile).use { zip -> for (entry in zip.entries()) read(zip, entry) { _, _ -> } }
  }

  /** The text of one entry, as UTF-8, or null when the zip has no such entry. */
  fun text(zipFile: File, entryName: String): String? =
    ZipFile(zipFile).use { zip ->
      zip.getEntry(entryName)?.let { entry -> zip.getInputStream(entry).use { it.readBytes() }.toString(Charsets.UTF_8) }
    }

  /** Saves one entry as a file, in place of any file there, which stays as it was when the entry cannot be read. */
  fun save(zipFile: File, entryName: String, target: File) {
    ZipFile(zipFile).use { zip ->
      val entry = zip.getEntry(entryName) ?: throw IOException("The zip has no $entryName.")
      save(zip, entry, target, File(target.path + ".partial"))
    }
  }

  /** Saves an entry as a file, which has the name `partial` until it is whole. */
  fun save(zip: ZipFile, entry: ZipEntry, target: File, partial: File) {
    try {
      partial.outputStream().use { output -> read(zip, entry) { bytes, count -> output.write(bytes, 0, count) } }
      // A rename replaces a file on Android, but not on Windows, where the tests also run.
      if (!partial.renameTo(target)) partial.copyTo(target, overwrite = true)
    } finally {
      partial.delete()
    }
  }

  /** Gives `use` the bytes of an entry, a part at a time. ZipFile compares no checksum, so this throws for a wrong one. */
  private fun read(zip: ZipFile, entry: ZipEntry, use: (ByteArray, Int) -> Unit) {
    val buffer = ByteArray(64 * 1024)
    var size = 0L
    val crc = CRC32()
    zip.getInputStream(entry).use { stream ->
      while (true) {
        val count = stream.read(buffer)
        if (count < 0) break
        size += count
        crc.update(buffer, 0, count)
        use(buffer, count)
      }
    }
    val whole = (entry.size < 0 || entry.size == size) && (entry.crc < 0 || entry.crc == crc.value)
    if (!whole) throw IOException("${entry.name} is damaged.")
  }
}
