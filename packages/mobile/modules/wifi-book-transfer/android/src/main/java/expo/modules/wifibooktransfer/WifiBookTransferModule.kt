package expo.modules.wifibooktransfer

import android.content.Context
import android.net.NetworkInfo
import android.net.Uri
import android.net.wifi.WifiInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.provider.Settings
import android.util.Log
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.util.zip.ZipFile

private const val TAG = "WifiBookTransfer"

// The three ports of the protocol, which Bloom Editors in the field use: WiFiAdvertiser broadcasts on the first,
// BloomReaderUDPListener listens on the second, and WiFiPublisher sends the book to the third.
private const val ADVERTISEMENT_PORT = 5913
private const val REQUEST_PORT = 5915
private const val FILE_PORT = 5914

// The existing Bloom Reader receives each advertisement into a buffer of this size.
private const val ADVERTISEMENT_BUFFER_SIZE = 15000

// As in the existing Bloom Reader, a transfer that waits longer than this for its next block of data has failed.
private const val BLOCK_TIMEOUT_MS = 1000

// A request's head (its first line and headers) that takes longer than this to arrive, or has more lines than this, is
// refused, so that a sender that never finishes its head cannot keep Bloom Editor's books waiting behind it.
private const val HEAD_TIMEOUT_MS = 10_000L
private const val MAX_HEAD_LINES = 100

/**
 * The sockets for receiving books from Bloom Editor over WiFi, as the existing Bloom Reader's NewBookListenerService,
 * SyncServer and AcceptFileHandler use them. The decisions (which advertisement to answer, what to report, what to do
 * with a book that arrives) are made in JavaScript, in src/storage/wifiReceive.ts. A book's bytes go straight to a file
 * and never cross to JavaScript.
 */
class WifiBookTransferModule : Module() {
  private var listener: AdvertisementListener? = null
  private var server: FileServer? = null
  // Numbers each server, so that JavaScript can tell an event of a server that it stopped from one of the server that
  // it started next.
  private var serverCount = 0

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "The app has no context." }.applicationContext

  private val wifiManager: WifiManager
    get() = context.getSystemService(Context.WIFI_SERVICE) as WifiManager

  override fun definition() = ModuleDefinition {
    Name("WifiBookTransfer")

    Events("onAdvertisement", "onFileReceiving", "onFileReceived")

    // The name of the WiFi network that the phone is connected to, as the existing Bloom Reader reads it, or null when
    // WiFi is off or not connected. Android gives the name in double quotes, and gives "<unknown ssid>" to an app that
    // has no location permission.
    Function("wifiName") {
      val wifi = wifiManager
      @Suppress("DEPRECATION")
      val info: WifiInfo? = if (wifi.isWifiEnabled) wifi.connectionInfo else null
      if (info != null && isConnected(info)) info.ssid else null
    }

    // Whether the phone is itself a WiFi hotspot. Android has no public way to ask, so this uses the same hidden method
    // as the existing Bloom Reader, and says false when it cannot be called.
    Function("hotspotEnabled") {
      try {
        val method = WifiManager::class.java.getDeclaredMethod("isWifiApEnabled")
        method.isAccessible = true
        method.invoke(wifiManager) as Boolean
      } catch (e: Exception) {
        false
      }
    }

    // The phone's address for Bloom Editor to send the book to: the first site-local address of any network interface,
    // or an empty string when there is none, as in the existing Bloom Reader.
    Function("deviceAddress") {
      try {
        NetworkInterface.getNetworkInterfaces()?.asSequence()
          ?.flatMap { it.inetAddresses.asSequence() }
          ?.firstOrNull { it.isSiteLocalAddress }
          ?.hostAddress ?: ""
      } catch (e: IOException) {
        ""
      }
    }

    // The phone's name, which Bloom Editor shows: the name that the user gave it, else its model.
    Function("deviceName") {
      try {
        Settings.Global.getString(context.contentResolver, "device_name") ?: Build.MODEL
      } catch (e: Exception) {
        Build.MODEL
      }
    }

    // Listens for advertisements, sending each packet's text and the address of the computer that sent it.
    Function("startListening") {
      listener?.stop()
      listener = AdvertisementListener(wifiManager) { message, senderAddress ->
        sendEvent("onAdvertisement", mapOf("message" to message, "senderAddress" to senderAddress))
      }
    }

    Function("stopListening") {
      listener?.stop()
      listener = null
    }

    // Sends one UDP packet that asks the computer for the book that it advertises.
    AsyncFunction("sendBookRequest") { address: String, message: String ->
      DatagramSocket().use { socket ->
        val bytes = message.toByteArray(Charsets.UTF_8)
        socket.send(DatagramPacket(bytes, bytes.size, InetAddress.getByName(address), REQUEST_PORT))
      }
    }

    // Accepts the books that Bloom Editor sends, into the folder at a file:// URI, and gives the server's number, which
    // its events carry as `server`.
    Function("startFileServer") { folderUri: String ->
      val folder = File(requireNotNull(Uri.parse(folderUri).path) { "Not a file URI: $folderUri" })
      server?.stop()
      val id = ++serverCount
      server = FileServer(
        wifiManager,
        folder,
        onReceiving = { sendEvent("onFileReceiving", mapOf("server" to id)) },
        onReceived = { file ->
          sendEvent("onFileReceived", mapOf("server" to id, "uri" to file?.let { Uri.fromFile(it).toString() }))
        }
      )
      id
    }

    Function("stopFileServer") {
      server?.stop()
      server = null
    }

    // The text of one entry of the zip file at a file:// URI, as UTF-8, or null when the file or the entry is missing
    // or cannot be read. The existing Bloom Reader reads a book's version.txt this way.
    AsyncFunction("zipEntryText") { fileUri: String, entryName: String ->
      try {
        ZipFile(requireNotNull(Uri.parse(fileUri).path)).use { zip ->
          zip.getEntry(entryName)?.let { entry -> zip.getInputStream(entry).use { it.readBytes() }.toString(Charsets.UTF_8) }
        }
      } catch (e: Exception) {
        null
      }
    }

    OnDestroy {
      listener?.stop()
      server?.stop()
    }
  }
}

// Whether the phone has joined the WiFi network, or is getting its address on it, as the existing Bloom Reader asks.
private fun isConnected(info: WifiInfo): Boolean {
  val state = WifiInfo.getDetailedStateOf(info.supplicantState)
  return state == NetworkInfo.DetailedState.CONNECTED || state == NetworkInfo.DetailedState.OBTAINING_IPADDR
}

/** Receives the UDP packets that Bloom Editor broadcasts, on a thread of its own, until stopped. */
private class AdvertisementListener(wifi: WifiManager, onPacket: (String, String) -> Unit) {
  @Volatile private var running = true
  private val socket = DatagramSocket(null).apply {
    reuseAddress = true
    broadcast = true
    bind(InetSocketAddress(ADVERTISEMENT_PORT))
  }

  // Without it, many phones drop broadcast packets to save power.
  private val multicastLock = wifi.createMulticastLock("lock").apply {
    setReferenceCounted(false)
    acquire()
  }

  init {
    Thread {
      val buffer = ByteArray(ADVERTISEMENT_BUFFER_SIZE)
      while (running) {
        val packet = DatagramPacket(buffer, buffer.size)
        try {
          socket.receive(packet)
        } catch (e: IOException) {
          // stop() closes the socket, which ends the wait.
          if (running) Log.w(TAG, "Stopped listening for advertisements.", e)
          break
        }
        val text = String(packet.data, packet.offset, packet.length, Charsets.UTF_8).trim()
        onPacket(text, packet.address?.hostAddress ?: "")
      }
    }.apply {
      isDaemon = true
      start()
    }
  }

  fun stop() {
    running = false
    socket.close()
    if (multicastLock.isHeld) multicastLock.release()
  }
}

/**
 * The phone's HTTP server, which takes one book at a time on a thread of its own. Bloom Editor POSTs the book to
 * `/putfile?path=<file name>`; as in the existing Bloom Reader, any request whose target contains `/putfile` is taken,
 * whatever its method, and the response is the text `success` or `failure`.
 */
private class FileServer(
  wifi: WifiManager,
  private val folder: File,
  private val onReceiving: () -> Unit,
  private val onReceived: (File?) -> Unit
) {
  @Volatile private var running = true
  private val serverSocket = ServerSocket().apply {
    reuseAddress = true
    bind(InetSocketAddress(FILE_PORT))
  }

  @Suppress("DEPRECATION")
  private val wifiLock = wifi.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "file transfer lock").apply {
    setReferenceCounted(false)
    acquire()
  }

  init {
    Thread {
      while (running) {
        val client = try {
          serverSocket.accept()
        } catch (e: IOException) {
          // stop() closes the socket, which ends the wait.
          if (running) Log.w(TAG, "Stopped accepting books.", e)
          break
        }
        activeClient = client
        // Any exception, since one left uncaught on this thread would stop the app: a request whose target Uri cannot
        // read, for example.
        try {
          client.use { handle(it) }
        } catch (e: Exception) {
          Log.w(TAG, "A request failed.", e)
        } finally {
          activeClient = null
        }
      }
    }.apply {
      isDaemon = true
      start()
    }
  }

  // The connection of the book that is arriving, if one is. stop() closes it too, so that a book that is still arriving
  // when the screen closes fails, and Bloom Editor hears so, rather than being saved where nothing adds it.
  @Volatile private var activeClient: Socket? = null

  fun stop() {
    running = false
    serverSocket.close()
    try {
      activeClient?.close()
    } catch (e: IOException) {
      // Already closed.
    }
    if (wifiLock.isHeld) wifiLock.release()
  }

  private fun handle(client: Socket) {
    client.soTimeout = BLOCK_TIMEOUT_MS
    val input = client.getInputStream().buffered()
    val output = client.getOutputStream()
    val headDeadline = System.currentTimeMillis() + HEAD_TIMEOUT_MS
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
      val name = Uri.parse(target).getQueryParameter("path")
      file = if (name != null && isPlainFileName(name)) File(folder, name) else null
      if (file == null) Log.w(TAG, "Refused a book named \"$name\".")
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
      // A block that took longer than BLOCK_TIMEOUT_MS throws a SocketTimeoutException, a target that Uri cannot read
      // throws UnsupportedOperationException, and a book with no room for it an IOException.
      Log.w(TAG, "The book did not arrive whole.", e)
    }
    // A server that was stopped while the book arrived has nobody to add it.
    if (!running) received = false
    // A partial file is useless, as in the existing Bloom Reader.
    if (!received) file?.delete()
    try {
      respond(output, "200 OK", if (received) "success" else "failure")
    } finally {
      onReceived(if (received) file else null)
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
    val bytes = java.io.ByteArrayOutputStream()
    while (true) {
      if (System.currentTimeMillis() > deadline) throw IOException("The request's head took too long to arrive.")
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
