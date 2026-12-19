package expo.modules.appsharing

import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * What sharing needs from Android that expo-file-system and expo-sharing do not give: where the installed APK is, which
 * "Share Bloom Reader app" sends, and the device's name, which names a bundle of shared books, as in the existing Bloom
 * Reader.
 */
class AppSharingModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AppSharing")

    // The path of the app's installed APK, which any app may read. An app that Google Play installed from an App
    // Bundle is split into several APKs, and its base APK alone does not install, so it throws for one.
    Function("apkPath") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val info = context.applicationInfo
      if (!info.splitSourceDirs.isNullOrEmpty()) {
        throw IllegalStateException("The app is installed as split APKs, which cannot be shared as one file.")
      }
      info.publicSourceDir
    }

    // The name that the user gave the device in its settings, else its model, else "my", as the existing Bloom Reader
    // chooses.
    Function("deviceName") {
      val resolver = appContext.reactContext?.contentResolver
      val name = resolver?.let { Settings.Global.getString(it, "device_name") }
      when {
        !name.isNullOrBlank() -> name
        !Build.MODEL.isNullOrBlank() -> Build.MODEL
        else -> "my"
      }
    }
  }
}
