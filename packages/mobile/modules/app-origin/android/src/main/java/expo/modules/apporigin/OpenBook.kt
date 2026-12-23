package expo.modules.apporigin

import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.locks.ReentrantReadWriteLock
import java.util.zip.ZipFile
import kotlin.concurrent.read
import kotlin.concurrent.write

/**
 * The book that is open, whose zip stays open. As in the existing Bloom Reader (ZipFileOrUri), each of its files is
 * extracted into the book's folder the first time that the WebView asks for it, so that a large book opens at once. The
 * desktop's openBook.ts and OpenBook.swift do the same.
 */
class OpenBook {
  private class Current(val zip: ZipFile, val folder: File) {
    /** What the requests for one file take turns on, by the file's name in the zip. */
    val turns = ConcurrentHashMap<String, Any>()
  }

  // Extracting a file reads `current`, so opening and closing a book wait for the files that are being extracted.
  private val lock = ReentrantReadWriteLock()
  private var current: Current? = null

  /** Opens a book, in place of any open one, whose files go into the folder, and gives their names. */
  fun open(zipFile: File, folder: File): List<String> = lock.write {
    close()
    val zip = ZipFile(zipFile)
    current = Current(zip, folder.canonicalFile)
    ZipEntries.names(zip)
  }

  /** Closes the open book's zip, if one is open. */
  fun close() = lock.write {
    current?.zip?.close()
    current = null
  }

  /**
   * The file at `relativePath` in the folder that holds the folders of the openings, or null when there is none (see
   * AppOrigin.fileIn). A file of the open book is extracted when it is not there yet, which throws when it is damaged.
   */
  fun fileIn(folder: File, relativePath: String): File? {
    val file = AppOrigin.pathIn(folder, relativePath) ?: return null
    extract(file)
    return file.takeIf { it.isFile }
  }

  /** Extracts the file that goes at a canonical path, unless it is there already or is not one of the open book's. */
  private fun extract(file: File) {
    lock.read {
      val book = current ?: return
      if (!file.startsWith(book.folder)) return
      val entry = book.zip.getEntry(file.relativeTo(book.folder).invariantSeparatorsPath) ?: return
      if (entry.isDirectory) return
      synchronized(book.turns.computeIfAbsent(entry.name) { Any() }) {
        if (file.exists()) return
        file.parentFile?.mkdirs()
        // Beside the book's folder, so that no file that is only partly there has the name of one of the book's.
        ZipEntries.save(book.zip, entry, file, File.createTempFile("extracting", null, book.folder.parentFile))
      }
    }
  }
}
