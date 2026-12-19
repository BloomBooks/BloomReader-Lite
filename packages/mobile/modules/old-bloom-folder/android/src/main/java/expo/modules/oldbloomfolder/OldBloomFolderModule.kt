package expo.modules.oldbloomfolder

import android.os.Environment
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * Whether the folder "Bloom" at the root of the phone's shared storage exists, which the existing Bloom Reader kept books
 * in and which Bloom Editor copies books into over USB. Android lets any app see whether a folder there exists, without
 * a storage permission, as the existing Bloom Reader sees it (BookCollection.java, the "Check for Lost Books" entry).
 * Reading the folder needs the user to choose it in the Storage Access Framework's folder picker.
 */
class OldBloomFolderModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("OldBloomFolder")

    Function("exists") {
      @Suppress("DEPRECATION")
      File(Environment.getExternalStorageDirectory(), "Bloom").isDirectory
    }
  }
}
