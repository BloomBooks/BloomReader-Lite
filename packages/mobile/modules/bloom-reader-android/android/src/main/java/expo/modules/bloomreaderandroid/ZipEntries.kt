package expo.modules.bloomreaderandroid

import java.io.File
import java.io.IOException
import java.util.zip.ZipFile

/** Reads a book's zip file entry by entry, without unpacking the book. */
object ZipEntries {
  /** The names of the files in the zip, folders left out. A file in a folder has the folder's name before a "/". */
  fun names(zipFile: File): List<String> =
    ZipFile(zipFile).use { zip -> zip.entries().asSequence().filter { !it.isDirectory }.map { it.name }.toList() }

  /**
   * Throws unless every entry can be read to its end, as the existing Bloom Reader checks a book
   * (IOUtilities.isValidZipFile), so that a damaged book is found before it takes the place of a good one.
   */
  fun check(zipFile: File) {
    ZipFile(zipFile).use { zip ->
      val buffer = ByteArray(64 * 1024)
      for (entry in zip.entries()) {
        var size = 0L
        zip.getInputStream(entry).use { stream ->
          while (true) {
            val read = stream.read(buffer)
            if (read < 0) break
            size += read
          }
        }
        if (entry.size >= 0 && size != entry.size) throw IOException("${entry.name} is damaged.")
      }
    }
  }

  /** The text of one entry, as UTF-8, or null when the zip has no such entry. */
  fun text(zipFile: File, entryName: String): String? =
    ZipFile(zipFile).use { zip ->
      zip.getEntry(entryName)?.let { entry -> zip.getInputStream(entry).use { it.readBytes() }.toString(Charsets.UTF_8) }
    }

  /** Saves one entry as a file, in place of any file there, which stays as it was when the entry cannot be read. */
  fun save(zipFile: File, entryName: String, target: File) {
    val partial = File(target.path + ".partial")
    try {
      ZipFile(zipFile).use { zip ->
        val entry = zip.getEntry(entryName) ?: throw IOException("The zip has no $entryName.")
        zip.getInputStream(entry).use { input -> partial.outputStream().use { input.copyTo(it) } }
      }
      if (!partial.renameTo(target)) throw IOException("Could not save ${target.name}.")
    } finally {
      partial.delete()
    }
  }
}
