package expo.modules.apporigin

import java.io.File
import java.io.FileInputStream
import java.io.InputStream

/**
 * A file from its start to the last byte of a range that the WebView asked for. It must not begin at the range's first
 * byte: the WebView reads the request's Range header too, and skips that many bytes of any stream that it is given.
 */
class RangeStream(file: File, lastByte: Long) : InputStream() {
  private val inner = FileInputStream(file)
  private var remaining = lastByte + 1

  override fun read(): Int {
    if (remaining <= 0) return -1
    val b = inner.read()
    if (b >= 0) remaining--
    return b
  }

  override fun read(buffer: ByteArray, offset: Int, count: Int): Int {
    if (count == 0) return 0
    if (remaining <= 0) return -1
    val n = inner.read(buffer, offset, minOf(count.toLong(), remaining).toInt())
    if (n > 0) remaining -= n
    return n
  }

  override fun skip(count: Long): Long {
    val n = inner.skip(count.coerceIn(0, remaining))
    remaining -= n
    return n
  }

  /** The WebView takes this as the file's length, and refuses a range beyond it. It does not check when this is 0. */
  override fun available(): Int = if (remaining > Int.MAX_VALUE) 0 else remaining.toInt()

  override fun close() = inner.close()
}
