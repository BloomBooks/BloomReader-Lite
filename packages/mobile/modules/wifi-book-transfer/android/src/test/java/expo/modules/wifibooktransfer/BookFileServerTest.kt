package expo.modules.wifibooktransfer

import java.io.File
import java.net.Socket
import java.util.concurrent.CompletableFuture
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class BookFileServerTest {
  @get:Rule val folder = TemporaryFolder()

  /** What the server gave `onReceived`: the file, or null for a book that failed, and the function for the verdict. */
  private class Received(val file: File?, val answer: (Boolean) -> Unit)

  private val received = LinkedBlockingQueue<Received>()
  private var server: BookFileServer? = null

  private fun start(verdictTimeoutMs: Long = 30_000): BookFileServer =
    BookFileServer(0, folder.root, onReceiving = {}, onReceived = { file, answer -> received.add(Received(file, answer)) }, verdictTimeoutMs)
      .also { server = it }

  @After fun stopServer() {
    server?.stop()
  }

  /**
   * Sends a request for a book of `length` bytes with only the bytes given, on a thread of its own, and gives the
   * body of the response once the server has sent it.
   */
  private fun send(server: BookFileServer, path: String, bytes: ByteArray, length: Int = bytes.size): CompletableFuture<String> =
    CompletableFuture.supplyAsync {
      Socket("127.0.0.1", server.port).use { socket ->
        socket.getOutputStream().apply {
          write("POST /putfile?path=$path HTTP/1.1\r\nContent-Length: $length\r\n\r\n".toByteArray())
          write(bytes)
          flush()
        }
        socket.getInputStream().readBytes().toString(Charsets.UTF_8).substringAfter("\r\n\r\n")
      }
    }

  private fun nextReceived() = requireNotNull(received.poll(10, TimeUnit.SECONDS)) { "The server reported no book." }

  private fun CompletableFuture<String>.body() = get(10, TimeUnit.SECONDS)

  private fun answersOnlyAfterTheVerdict(added: Boolean, expected: String) {
    val book = "a book".toByteArray()
    val response = send(start(), "The%20Moon.bloompub", book)
    val arrived = nextReceived()
    assertEquals(File(folder.root, "The Moon.bloompub"), arrived.file)
    assertEquals("a book", arrived.file?.readText())
    // The whole book is on the phone, and Bloom Editor still waits for its answer.
    Thread.sleep(300)
    assertFalse(response.isDone)
    arrived.answer(added)
    assertEquals(expected, response.body())
  }

  @Test fun `a book that the app added is answered success, once the app says so`() =
    answersOnlyAfterTheVerdict(added = true, expected = "success")

  @Test fun `a book that arrived whole and that the app could not add is answered failure`() =
    answersOnlyAfterTheVerdict(added = false, expected = "failure")

  @Test fun `a book with no verdict in time is answered failure`() {
    val response = send(start(verdictTimeoutMs = 200), "The%20Moon.bloompub", "a book".toByteArray())
    nextReceived()
    assertEquals("failure", response.body())
  }

  @Test fun `a book that breaks off is answered failure at once, and its file is deleted`() {
    val response = send(start(), "The%20Moon.bloompub", "a b".toByteArray(), length = 6)
    assertNull(nextReceived().file)
    assertEquals("failure", response.body())
    assertFalse(File(folder.root, "The Moon.bloompub").exists())
  }

  @Test fun `a book named with a folder is answered failure, and nothing is written`() {
    val response = send(start(), "..%2FThe%20Moon.bloompub", "a book".toByteArray())
    assertNull(nextReceived().file)
    assertEquals("failure", response.body())
    assertTrue(folder.root.list().isNullOrEmpty())
  }

  @Test fun `a server stopped while a book waits for its verdict still answers Bloom Editor`() {
    val server = start()
    val response = send(server, "The%20Moon.bloompub", "a book".toByteArray())
    val arrived = nextReceived()
    server.stop()
    arrived.answer(true)
    assertEquals("success", response.body())
  }

  @Test fun `a server stopped while a book arrives answers failure or drops the connection`() {
    val server = start()
    val response = send(server, "The%20Moon.bloompub", "a b".toByteArray(), length = 6)
    // The book's first bytes are on the phone once its file exists.
    val file = File(folder.root, "The Moon.bloompub")
    val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10)
    while (!file.exists() && System.nanoTime() < deadline) Thread.sleep(10)
    server.stop()
    val body = try {
      response.body()
    } catch (e: java.util.concurrent.ExecutionException) {
      "dropped"
    }
    assertTrue(body, body == "failure" || body == "dropped" || body == "")
    assertNull(nextReceived().file)
    assertFalse(file.exists())
  }

  @Test fun `the path parameter is decoded as Bloom Editor encodes it`() {
    assertEquals("The Moon & Sun+.bloompub", pathParameter("/putfile?path=The%20Moon%20%26%20Sun%2B.bloompub"))
    assertEquals("বই.bloompub", pathParameter("/putfile?x=1&path=%E0%A6%AC%E0%A6%87.bloompub#top"))
    assertNull(pathParameter("/putfile"))
  }
}
