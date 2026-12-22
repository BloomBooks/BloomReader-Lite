package expo.modules.bloomreaderandroid

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.content.pm.ActivityInfo
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Looper
import android.os.SystemClock
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Log
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.view.WindowInsets
import android.view.WindowInsetsController
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * What the app needs from Android that Expo's own modules do not give. WiFi transfer has its own module,
 * modules/wifi-book-transfer.
 */
class BloomReaderAndroidModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("BloomReaderAndroid")

    // The path of the app's installed APK, which any app may read and which "Share Bloom Reader app" sends. An app that
    // Google Play installed from an App Bundle is split into several APKs, and its base APK alone does not install, so
    // it throws for one.
    Function("apkPath") {
      val info = context.applicationInfo
      if (!info.splitSourceDirs.isNullOrEmpty()) {
        throw IllegalStateException("The app is installed as split APKs, which cannot be shared as one file.")
      }
      info.publicSourceDir
    }

    // The name that the user gave the device in its settings, as Android stores it, or null when it has none or reading
    // it throws. A bundle of shared books and the WiFi transfer's book request are named with it.
    Function("deviceName") {
      try {
        Settings.Global.getString(context.contentResolver, "device_name")
      } catch (e: Exception) {
        null
      }
    }

    // The application id, such as "org.sil.bloom.reader.preview", for the analytics.
    Function("packageName") { context.packageName }

    // The build number (versionCode) of the installed app, as text, for the analytics.
    Function("versionCode") {
      val info = context.packageManager.getPackageInfo(context.packageName, 0)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        info.longVersionCode.toString()
      } else {
        @Suppress("DEPRECATION")
        info.versionCode.toString()
      }
    }

    // The package name of the app that installed this one, such as "com.android.vending" for Google Play, or null
    // when Android knows none, as for an APK installed with adb. The analytics' "Install Attributed" event sends it.
    Function("installer") {
      val packageManager = context.packageManager
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          packageManager.getInstallSourceInfo(context.packageName).installingPackageName
        } else {
          @Suppress("DEPRECATION")
          packageManager.getInstallerPackageName(context.packageName)
        }
      } catch (e: Exception) {
        null
      }
    }

    // Whether the folder "Bloom" at the root of the phone's shared storage exists, which the existing Bloom Reader kept
    // books in and which Bloom Editor copies books into over USB. Android lets any app see whether a folder there
    // exists, without a storage permission, as the existing Bloom Reader sees it (BookCollection.java, the "Check for
    // Lost Books" entry). Reading the folder needs the user to choose it in the Storage Access Framework's folder picker.
    Function("oldBloomFolderExists") {
      @Suppress("DEPRECATION")
      File(Environment.getExternalStorageDirectory(), "Bloom").isDirectory
    }

    // Whether a file in the folder "Bloom" can be seen without permission to read the folder, as the existing Bloom
    // Reader looks for deviceId.json there at each start (MainActivity.requestPermissionToReadDeviceIdJsonIfNeeded).
    Function("oldBloomFolderFileExists") { name: String ->
      @Suppress("DEPRECATION")
      File(File(Environment.getExternalStorageDirectory(), "Bloom"), name).exists()
    }

    // Where the books on a removable SD card are, as the existing Bloom Reader looks for them
    // (BookCollection.getLocalAndRemovableBooksDirectories): `privateBooksFolder` is the file:// URL of the folder
    // "Books" in the app's own folder on the card, which the app reads without permission, when it exists; otherwise
    // `bloomExternalVolume` is the card's volume id, such as "1DE5-2C02", when the card has a folder "BloomExternal"
    // at its root, which the app reads only through the Storage Access Framework, once the user has chosen it.
    Function("sdCardBooks") {
      val appFolders = context.getExternalFilesDirs("")
      val privateBooks = appFolders.getOrNull(1)?.let { File(it, "Books") }?.takeIf { it.exists() }
      val removableRoot = if (privateBooks == null) removableStorageRoot(appFolders) else null
      mapOf(
        "privateBooksFolder" to privateBooks?.let { Uri.fromFile(it).toString() },
        "bloomExternalVolume" to removableRoot?.takeIf { File(it, "BloomExternal").exists() }?.name
      )
    }

    // The name of a file that another app shares through a content:// URI, such as "The Moon.bloompub": the
    // DISPLAY_NAME that the app owning the URI gives, or null when it gives none or refuses to be asked. The URI itself
    // seldom holds the name, and the existing Bloom Reader chooses what to do with a file by the end of its name.
    Function("displayName") { uri: String ->
      val name: String? = try {
        val resolver = appContext.reactContext?.contentResolver
        resolver?.query(Uri.parse(uri), arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
          if (cursor.moveToFirst() && !cursor.isNull(0)) cursor.getString(0) else null
        }
      } catch (e: SecurityException) {
        null
      } catch (e: IllegalArgumentException) {
        null
      }
      name
    }

    // Whether the device's location service is on, as the existing Bloom Reader reads it (MainActivity.isLocationEnabled).
    Function("isLocationEnabled") {
      try {
        @Suppress("DEPRECATION")
        Settings.Secure.getInt(context.contentResolver, Settings.Secure.LOCATION_MODE) !=
          Settings.Secure.LOCATION_MODE_OFF
      } catch (e: Settings.SettingNotFoundException) {
        false
      }
    }

    // The last location that each of the device's location providers knows, leaving out those that know none, as the
    // existing Bloom Reader reads them for each analytics event (ReportAnalyticsTask.setLocations). Empty without the
    // permission. `provider` is the provider asked; `source` is the one that found the location, which may differ for
    // "passive".
    Function("lastKnownLocations") {
      val manager = locationManager() ?: return@Function emptyList<Map<String, Any>>()
      if (!hasFineLocationPermission()) return@Function emptyList<Map<String, Any>>()
      manager.allProviders.mapNotNull { provider ->
        try {
          manager.getLastKnownLocation(provider)?.let { location ->
            mapOf(
              "provider" to provider,
              "source" to (location.provider ?: provider),
              "latitude" to location.latitude,
              "longitude" to location.longitude,
              "accuracy" to location.accuracy.toDouble(),
              "time" to location.time.toDouble(),
              "ageMs" to ((SystemClock.elapsedRealtimeNanos() - location.elapsedRealtimeNanos) / 1_000_000).toDouble()
            )
          }
        } catch (e: SecurityException) {
          null
        }
      }
    }

    // Asks for a location every hour from the first of the gps, network and passive providers that the device has, as
    // the existing Bloom Reader does (MainActivity.requestLocationUpdates). The locations themselves are ignored; the
    // requests keep the last known location recent. Once for each run of the app.
    Function("keepLocationCurrent") {
      if (keepingLocationCurrent || !hasFineLocationPermission()) return@Function
      val manager = locationManager() ?: return@Function
      val providers = manager.allProviders
      val provider = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER)
        .firstOrNull { it in providers } ?: return@Function
      try {
        manager.requestLocationUpdates(provider, 60 * 60 * 1000L, 0f, ignoredLocations, Looper.getMainLooper())
        keepingLocationCurrent = true
      } catch (e: Exception) {
        // A location is not worth stopping the app for.
        Log.e("locationError", "unable to request location updates", e)
      }
    }
    // Asks Android for the screen's orientation, as the existing Bloom Reader's ReaderActivity does when Bloom Player
    // reports the book's properties: "portrait" and "landscape" turn only between that orientation and its reverse,
    // and "any" follows the device, as the existing Bloom Reader's main screen does.
    AsyncFunction("requestOrientation") { orientation: String ->
      appContext.throwingActivity.requestedOrientation = when (orientation) {
        "portrait" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
        "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
      }
    }.runOnQueue(Queues.MAIN)

    // Shows or hides the status bar and the navigation bar, as the existing Bloom Reader's ReaderActivity does with
    // SYSTEM_UI_FLAG_IMMERSIVE_STICKY: a hidden bar shows for a moment when the user swipes from its edge. Before
    // Android 11 it uses the same flags, and keeps the decor view's other flags, which edge-to-edge layout sets.
    AsyncFunction("setSystemBars") { statusBar: Boolean, navigationBar: Boolean ->
      val window = appContext.throwingActivity.window
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val controller = window.insetsController ?: return@AsyncFunction
        controller.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        val show = (if (statusBar) WindowInsets.Type.statusBars() else 0) or
          (if (navigationBar) WindowInsets.Type.navigationBars() else 0)
        val hide = (WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars()) and show.inv()
        if (show != 0) controller.show(show)
        if (hide != 0) controller.hide(hide)
      } else {
        setSystemUiFlags(window.decorView, statusBar, navigationBar)
      }
    }.runOnQueue(Queues.MAIN)

    // Hides the on-screen keyboard, as the existing Bloom Reader's BloomLibraryActivity does for Bloom Library's
    // close_keyboard message. Any view's window token names the window; the focused view is the library's WebView.
    AsyncFunction("hideKeyboard") {
      val activity = appContext.throwingActivity
      val view = activity.currentFocus ?: activity.window.decorView
      val inputMethodManager = activity.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
      inputMethodManager.hideSoftInputFromWindow(view.windowToken, 0)
    }.runOnQueue(Queues.MAIN)
  }

  // The existing Bloom Reader's flags, before Android 11. The decor view's other flags stay as they are.
  @Suppress("DEPRECATION")
  private fun setSystemUiFlags(decorView: View, statusBar: Boolean, navigationBar: Boolean) {
    var flags = 0
    if (!statusBar) flags = flags or View.SYSTEM_UI_FLAG_FULLSCREEN
    if (!navigationBar) flags = flags or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
    if (flags != 0) flags = flags or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
    val ours = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
    decorView.systemUiVisibility = (decorView.systemUiVisibility and ours.inv()) or flags
  }

  private var keepingLocationCurrent = false

  // Android versions before 11 have no default for the last three methods.
  private val ignoredLocations = object : LocationListener {
    override fun onLocationChanged(location: Location) {}
    @Deprecated("Deprecated in Android")
    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
    override fun onProviderEnabled(provider: String) {}
    override fun onProviderDisabled(provider: String) {}
  }

  // The root of the removable storage, such as /storage/1DE5-2C02, as the existing Bloom Reader finds it
  // (IOUtilities.removablePublicStorageRoot): the primary shared storage when that is removable, or else the volume of
  // one of the app's folders that is.
  private fun removableStorageRoot(appFolders: Array<File?>): File? {
    @Suppress("DEPRECATION")
    if (Environment.isExternalStorageRemovable()) return Environment.getExternalStorageDirectory()
    return appFolders.filterNotNull().firstNotNullOfOrNull { folder ->
      val androidFolder = folder.path.indexOf("/Android/")
      if (androidFolder <= 0) return@firstNotNullOfOrNull null
      File(folder.path.substring(0, androidFolder)).takeIf {
        try {
          Environment.isExternalStorageRemovable(it)
        } catch (e: IllegalArgumentException) {
          false
        }
      }
    }
  }

  private fun locationManager() = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager

  private fun hasFineLocationPermission() =
    context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
}
