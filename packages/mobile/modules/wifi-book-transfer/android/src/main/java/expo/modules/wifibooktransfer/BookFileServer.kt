package expo.modules.wifibooktransfer

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit

// As in the existing Bloom Reader, a transfer that waits longer than this for its next block of data has failed.
private const val BLOCK_TIMEOUT_MS = 1000

// A request's head (its first line and headers) that takes longer than this to arrive, or has more lines than this, is
// refused, so that a sender that never finishes its head cannot keep Bloom Editor's books waiting behind it.
private const val HEAD_TIMEOUT_MS = 10_000L
private const val MAX_HEAD_LINES = 100

// How long the answer to Bloom Editor waits for the app to say whether it added the book. Bloom Editor sets no limit
// on its wait for the answer, but it offers the book to no other phone until the answer comes.
private const val DEFAULT_VERDICT_TIMEOUT_MS = 60_000L

/**
 * The phone's HTTP server, which takes one book at a time on a thread of its own. Bloom Editor POSTs the book to
 * `/putfile?path=<file name>`; as in the existing Bloom Reader, any request whose target contains `/putfile` is taken,
 * whatever its method, and the response is the text `success` or `failure`.
 *
 * A book that arrives whole goes to `onReceived`, and the response then waits for `answer` to give the verdict:
 * whether the app added the book. It waits for at most `verdictTimeoutMs`, and says `success` only for a book that was
 * added. A book that does not arrive whole is answered `failure` at once, and `onReceived` then gets no file.
 *
 * `onStopped` is called once, when the server has been stopped and has answered its last book.
 *
 * This class uses nothing of Android, so that its tests run on a computer.
 */
internal class BookFileServer(
  port: Int,
  private val folder: File,
  private val onReceiving: () -> Unit,
  private val onReceived: (file: File?) -> Unit,
  private val verdictTimeoutMs: Long = DEFAULT_VERDICT_TIMEOUT_MS,
  private val warn: (message: String, cause: Exception?) -> Unit = { _, _ -> },
  private val onStopped: () -> Unit = {}
) {
  @Volatile private var running = true
  private val serverSocket = ServerSocket().apply {
    reuseAddress = true
    bind(InetSocketAddress(port))
  }

  /** The port that the server listens on, which is the one asked for unless that was 0. */
  val port: Int get() = serverSocket.localPort

  // The connection of the book that is arriving, if one is. stop() closes it, so that a book that is still arriving
  // when the screen closes fails, and Bloom Editor hears so, rather than being saved where nothing adds it.
  @Volatile private var activeClient: Socket? = null

  // Where the verdict on the book that arrived goes, while the response waits for it.
  @Volatile private var pendingVerdict: ArrayBlockingQueue<Boolean>? = null

  init {
    Thread {
      while (running) {
        val client = try {
          serverSocket.accept()
        } catch (e: IOException) {
          // stop() closes the socket, which ends the wait.
          if (running) warn("Stopped accepting books.", e)
          break
        }
        activeClient = client
        // Any exception, since one left uncaught on this thread would stop the app.
        try {
          client.use { handle(it) }
        } catch (e: Exception) {
          warn("A request failed.", e)
        } finally {
          activeClient = null
        }
      }
      onStopped()
    }.apply {
      isDaemon = true
      start()
    }
  }

  /** Gives the verdict on the book that `onReceived` got last: whether the app added it. */
  fun answer(added: Boolean) {
    pendingVerdict?.offer(added)
  }

  /**
   * Stops taking books. A book that is still arriving fails. A book that has arrived whole, and whose verdict the
   * response waits for, keeps its connection. With `keepArrivedBook`, the response goes on waiting, because the app
   * is adding that book and Bloom Editor should hear the result. Without it, nobody is adding the book, and the
   * response is `failure` at once.
   */
  fun stop(keepArrivedBook: Boolean) {
    running = false
    serverSocket.close()
    val verdict = pendingVerdict
    if (verdict != null) {
      if (!keepArrivedBook) verdict.offer(false)
      return
    }
    try {
      activeClient?.close()
    } catch (e: IOException) {
      // Already closed.
    }
  }

  private fun handle(client: Socket) {
    client.soTimeout = BLOCK_TIMEOUT_MS
    val input = client.getInputStream().buffered()
    val output = client.getOutputStream()
    val headDeadline = now() + HEAD_TIMEOUT_MS
    val target = readLine(input, headDeadline)?.split(" ")?.getOrNull(1) ?: return
    val headers = mutableMapOf<String, String>()
    var lines = 0
    while (true) {
      if (++lines > MAX_HEAD_LINES) throw IOException("The request has too many headers.")
      val line = readLine(input, headDeadline) ?: return
      if (line.isEmpty()) break
      val colon = line.indexOf(':')
      if (colon > 0) headers[line.substring(0, colon).trim().lowercase()] = line.substring(colon + 1).trim()
    }
    if (!target.contains("/putfile")) {
      respond(output, "404 Not Found", "")
      return
    }
    onReceiving()
    var file: File? = null
    var received = false
    try {
      val name = pathParameter(target)
      file = if (name != null && isPlainFileName(name)) File(folder, name) else null
      if (file == null) warn("Refused a book named \"$name\".", null)
      if (headers["expect"].equals("100-continue", ignoreCase = true)) {
        output.write("HTTP/1.1 100 Continue\r\n\r\n".toByteArray(Charsets.US_ASCII))
        output.flush()
      }
      val length = headers["content-length"]?.toLongOrNull()
      if (file != null && length != null) {
        folder.mkdirs()
        // A book bigger than the space left is refused before it is written, rather than filling the phone.
        if (length > folder.usableSpace) throw IOException("There is no room for a book of $length bytes.")
        received = file.outputStream().buffered().use { copy(input, it, length) } == length
      }
    } catch (e: Exception) {
      // Any failure to read or save the book; the exception says which.
      warn("The book did not arrive whole.", e)
    }
    // stop() reads pendingVerdict after it sets `running`, so setting it before the check of `running` means that a
    // stop either finds the verdict pending and keeps the connection, or is seen here.
    val verdict = ArrayBlockingQueue<Boolean>(1)
    if (received) pendingVerdict = verdict
    // A server that was stopped while the book arrived has nobody to add it.
    if (!running) received = false
    if (!received) {
      pendingVerdict = null
      // A partial file is useless, as in the existing Bloom Reader.
      file?.delete()
      try {
        respond(output, "200 OK", "failure")
      } finally {
        onReceived(null)
      }
      return
    }
    try {
      onReceived(file)
      val added = verdict.poll(verdictTimeoutMs, TimeUnit.MILLISECONDS)
      if (added == null) warn("The app did not say whether it added the book.", null)
      respond(output, "200 OK", if (added == true) "success" else "failure")
    } finally {
      pendingVerdict = null
    }
  }

  // A name that writes into the folder itself, not above it or into a folder in it.
  private fun isPlainFileName(name: String) =
    name.isNotEmpty() && name != "." && name != ".." && !name.contains('/') && !name.contains('\\') && !name.contains('\u0000')

  // Copies at most `length` bytes, and gives the number copied, which is less when the sender stops early.
  private fun copy(input: InputStream, output: OutputStream, length: Long): Long {
    val buffer = ByteArray(64 * 1024)
    var copied = 0L
    while (copied < length) {
      val read = input.read(buffer, 0, minOf(buffer.size.toLong(), length - copied).toInt())
      if (read < 0) break
      output.write(buffer, 0, read)
      copied += read
    }
    return copied
  }

  // One line of the request's head, without its line ending, or null at the end of the stream.
  private fun readLine(input: InputStream, deadline: Long): String? {
    val bytes = ByteArrayOutputStream()
    while (true) {
      if (now() > deadline) throw IOException("The request's head took too long to arrive.")
      val b = input.read()
      if (b < 0) return if (bytes.size() == 0) null else bytes.toString("ISO-8859-1")
      if (b == '\n'.code) break
      if (bytes.size() >= 8192) throw IOException("A line of the request is too long.")
      bytes.write(b)
    }
    return bytes.toString("ISO-8859-1").trimEnd('\r')
  }

  private fun respond(output: OutputStream, status: String, body: String) {
    val bytes = body.toByteArray(Charsets.UTF_8)
    val head = "HTTP/1.1 $status\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n"
    output.write(head.toByteArray(Charsets.US_ASCII))
    output.write(bytes)
    output.flush()
  }
}

// A clock that does not jump when the phone's time is set.
private fun now() = System.nanoTime() / 1_000_000

/**
 * The value of the `path` parameter of a request's target, decoded, or null when it has none. A value that cannot be
 * decoded throws IllegalArgumentException.
 */
internal fun pathParameter(target: String): String? {
  val query = target.substringBefore('#').substringAfter('?', "")
  val parameter = query.split('&').firstOrNull { it.substringBefore('=') == "path" } ?: return null
  return URLDecoder.decode(parameter.substringAfter('=', ""), "UTF-8")
}
