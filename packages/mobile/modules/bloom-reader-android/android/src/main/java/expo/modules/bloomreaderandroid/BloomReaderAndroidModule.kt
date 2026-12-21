package expo.modules.bloomreaderandroid

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Looper
import android.os.SystemClock
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Log
import expo.modules.kotlin.exception.Exceptions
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

  private fun locationManager() = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager

  private fun hasFineLocationPermission() =
    context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
}
