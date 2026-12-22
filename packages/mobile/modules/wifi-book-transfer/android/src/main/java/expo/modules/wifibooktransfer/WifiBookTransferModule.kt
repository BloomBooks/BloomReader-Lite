package expo.modules.wifibooktransfer

import android.content.Context
import android.net.NetworkInfo
import android.net.Uri
import android.net.wifi.WifiInfo
import android.net.wifi.WifiManager
import android.util.Log
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.IOException
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.util.concurrent.ConcurrentHashMap

private const val TAG = "WifiBookTransfer"

// The three ports of the protocol, which Bloom Editors in the field use: WiFiAdvertiser broadcasts on the first,
// BloomReaderUDPListener listens on the second, and WiFiPublisher sends the book to the third.
private const val ADVERTISEMENT_PORT = 5913
private const val REQUEST_PORT = 5915
private const val FILE_PORT = 5914

// The existing Bloom Reader receives each advertisement into a buffer of this size.
private const val ADVERTISEMENT_BUFFER_SIZE = 15000

/**
 * The sockets for receiving books from Bloom Editor over WiFi, as the existing Bloom Reader's NewBookListenerService,
 * SyncServer and AcceptFileHandler use them. The decisions (which advertisement to answer, what to report, what to do
 * with a book that arrives, what to answer Bloom Editor about it) are made in JavaScript, in src/storage/wifiReceive.ts.
 * A book's bytes go straight to a file and never cross to JavaScript.
 */
class WifiBookTransferModule : Module() {
  private var listener: AdvertisementListener? = null
  private var server: LockedFileServer? = null
  // Numbers each server, so that JavaScript can tell an event of a server that it stopped from one of the server that
  // it started next.
  private var serverCount = 0
  // Each server by its number, until it has stopped and answered its last book.
  private val servers = ConcurrentHashMap<Int, LockedFileServer>()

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
    // its events carry as `server`. After an onFileReceived event with a URI, Bloom Editor's answer waits for
    // answerBook.
    Function("startFileServer") { folderUri: String ->
      val folder = File(requireNotNull(Uri.parse(folderUri).path) { "Not a file URI: $folderUri" })
      server?.stop(keepArrivedBook = false)
      val id = ++serverCount
      server = LockedFileServer(
        wifiManager,
        folder,
        onReceiving = { sendEvent("onFileReceiving", mapOf("server" to id)) },
        onReceived = { file ->
          sendEvent("onFileReceived", mapOf("server" to id, "uri" to file?.let { Uri.fromFile(it).toString() }))
        },
        onStopped = { servers.remove(id) }
      ).also { servers[id] = it }
      id
    }

    // Says whether the app added the book that a server's last onFileReceived event gave, which is what Bloom Editor is
    // then answered: "success" or "failure".
    Function("answerBook") { serverId: Int, added: Boolean ->
      servers[serverId]?.answer(added)
    }

    // Stops the server. `keepArrivedBook` says that JavaScript got the server's last onFileReceived event with a URI
    // and will call answerBook for it; without it, a book that waits for its verdict is answered "failure" at once.
    Function("stopFileServer") { keepArrivedBook: Boolean ->
      server?.stop(keepArrivedBook)
      server = null
    }

    OnDestroy {
      listener?.stop()
      server?.stop(keepArrivedBook = false)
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

/** The server that takes the books, which keeps the phone's WiFi awake until it has stopped and answered its last book. */
private class LockedFileServer(
  wifi: WifiManager,
  folder: File,
  onReceiving: () -> Unit,
  onReceived: (File?) -> Unit,
  onStopped: () -> Unit
) {
  @Suppress("DEPRECATION")
  private val wifiLock = wifi.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "file transfer lock").apply {
    setReferenceCounted(false)
    acquire()
  }

  private val server = BookFileServer(
    FILE_PORT,
    folder,
    onReceiving,
    onReceived,
    warn = { message, cause -> Log.w(TAG, message, cause) },
    onStopped = {
      if (wifiLock.isHeld) wifiLock.release()
      onStopped()
    }
  )

  fun answer(added: Boolean) = server.answer(added)

  fun stop(keepArrivedBook: Boolean) = server.stop(keepArrivedBook)
}
