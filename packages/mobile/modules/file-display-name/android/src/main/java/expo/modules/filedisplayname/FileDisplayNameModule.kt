package expo.modules.filedisplayname

import android.net.Uri
import android.provider.OpenableColumns
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The name of a file that another app shares through a content:// URI, such as "The Moon.bloompub". The URI itself
 * seldom holds the name, and expo-file-system does not give it, so the existing Bloom Reader's way of choosing what to
 * do with a file, by the end of its name, needs this.
 */
class FileDisplayNameModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FileDisplayName")

    // The DISPLAY_NAME that the app owning the URI gives, or null when it gives none or refuses to be asked.
    Function("displayName") { uri: String ->
      val resolver = appContext.reactContext?.contentResolver
      val name: String? = try {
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
  }
}
