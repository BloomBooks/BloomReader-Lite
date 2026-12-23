package expo.modules.bloomreaderandroid

import android.Manifest
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.OpenableColumns
import android.provider.Settings
import android.view.inputmethod.InputMethodManager
import androidx.lifecycle.ProcessLifecycleOwner
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import kotlin.system.exitProcess
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * What the app needs from Android that Expo's own modules do not give. WiFi transfer has its own module,
 * modules/wifi-book-transfer.
 */
class BloomReaderAndroidModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val mainThread = Handler(Looper.getMainLooper())
  private val visibility = AppVisibility(ProcessLifecycleOwner.get()) { visible ->
    sendEvent("onAppVisibility", mapOf("visible" to visible))
  }

  override fun definition() = ModuleDefinition {
    Name("BloomReaderAndroid")

    // Whether the app is on the screen, for the analytics: once as the first listener is added, and then at each change
    // (see AppVisibility). React Native's AppState also changes when a dialog of Android's covers the app.
    Events("onAppVisibility")
    OnStartObserving("onAppVisibility") { mainThread.post { visibility.start() } }
    OnStopObserving("onAppVisibility") { mainThread.post { visibility.stop() } }
    OnDestroy { mainThread.post { visibility.stop() } }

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
    // Lost Books" entry). Reading the folder needs the storage permission or the user's choice of it in the folder picker.
    Function("oldBloomFolderExists") {
      @Suppress("DEPRECATION")
      File(Environment.getExternalStorageDirectory(), "Bloom").isDirectory
    }

    // The file:// URL of the folder "Bloom", through which the app reads it while it holds the storage permission that
    // Android 10 and earlier grant, as the existing Bloom Reader reads it then (BookCollection.getBloomDirectory).
    Function("oldBloomFolderUrl") {
      @Suppress("DEPRECATION")
      Uri.fromFile(File(Environment.getExternalStorageDirectory(), "Bloom")).toString()
    }

    // Whether a file in the folder "Bloom" can be seen without permission to read the folder, as the existing Bloom
    // Reader looks for deviceId.json there at each start (MainActivity.requestPermissionToReadDeviceIdJsonIfNeeded).
    Function("oldBloomFolderFileExists") { name: String ->
      @Suppress("DEPRECATION")
      File(File(Environment.getExternalStorageDirectory(), "Bloom"), name).exists()
    }

    // Whether Android recreated the activity from its saved state, as when it ended the app's process in the
    // background and the user came back to the app, rather than starting it afresh.
    Function("activityRecreated") { ActivityStart.recreated }

    // The URLs that other apps have opened the app with since the last call, apart from the one that first started it.
    Function("takeSentUrls") { ActivityStart.takeSentUrls() }

    // Whether the app runs in Firebase Test Lab, as Google Play's pre-launch report runs it. Test Lab says so in the
    // system setting "firebase.test.lab", which the existing Bloom Reader reads the same way
    // (BloomReaderApplication.IsRunningInFirebaseTestLab). No other module reads Android's system settings.
    Function("inFirebaseTestLab") {
      try {
        Settings.System.getString(context.contentResolver, "firebase.test.lab") == "true"
      } catch (e: Exception) {
        false
      }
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

    // Reading a book's zip file at a file:// URI without unpacking it (see ZipEntries): the names of its files, a check
    // that every entry can be read, the text of one entry, and one entry saved as a file.
    // They run on the IO dispatcher, because every module's other async functions wait for one that runs on Expo's own
    // thread, and a large book takes seconds to check.
    AsyncFunction("zipEntryNames") Coroutine { fileUri: String -> withContext(Dispatchers.IO) { ZipEntries.names(fileAt(fileUri)) } }
    AsyncFunction("checkZip") Coroutine { fileUri: String -> withContext(Dispatchers.IO) { ZipEntries.check(fileAt(fileUri)) } }
    AsyncFunction("zipEntryText") Coroutine { fileUri: String, entryName: String ->
      withContext(Dispatchers.IO) { ZipEntries.text(fileAt(fileUri), entryName) }
    }
    AsyncFunction("saveZipEntry") Coroutine { fileUri: String, entryName: String, toFileUri: String ->
      withContext(Dispatchers.IO) { ZipEntries.save(fileAt(fileUri), entryName, fileAt(toFileUri)) }
    }

    // Starts the app again in a new process, as the existing Bloom Reader's NeedNewerWebViewActivity.restartClicked does:
    // an alarm launches the app 100 ms from now, and this process ends at once. Only a new process loads the WebView
    // that the user has just updated.
    Function("restartApp") {
      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
        ?: throw IllegalStateException("The app has no launch intent.")
      val pending = PendingIntent.getActivity(
        context, 123456, launch, PendingIntent.FLAG_CANCEL_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      alarms.set(AlarmManager.RTC, System.currentTimeMillis() + 100, pending)
      exitProcess(0)
    }

    // Hides the on-screen keyboard, as the existing Bloom Reader's BloomLibraryActivity does for Bloom Library's
    // close_keyboard message. Any view's window token names the window; the focused view is the library's WebView.
    AsyncFunction("hideKeyboard") {
      val activity = appContext.throwingActivity
      val view = activity.currentFocus ?: activity.window.decorView
      val inputMethodManager = activity.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
      inputMethodManager.hideSoftInputFromWindow(view.windowToken, 0)
    }.runOnQueue(Queues.MAIN)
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

  // The file that a file:// URI names, percent-escapes decoded.
  private fun fileAt(uri: String) = File(requireNotNull(Uri.parse(uri).path))

  private fun locationManager() = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager

  private fun hasFineLocationPermission() =
    context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
}
