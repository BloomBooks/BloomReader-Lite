package expo.modules.bloomreaderandroid

import android.content.Context
import android.content.pm.ActivityInfo
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.OpenableColumns
import android.provider.Settings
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
  }
}
