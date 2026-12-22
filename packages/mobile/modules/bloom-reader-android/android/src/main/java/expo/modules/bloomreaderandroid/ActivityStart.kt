package expo.modules.bloomreaderandroid

import android.content.Intent

/**
 * How the app's activity last started, and the files that other apps have sent it since. MainActivity gives both,
 * through the config plugin plugins/withActivityStart.js, which says why no listener can.
 */
object ActivityStart {
  /** Whether Android recreated the activity from its saved state, as after it ended the process in the background. */
  @JvmStatic
  var recreated = false

  private val sentUrls = mutableListOf<String>()

  /** Keeps the URL of the file that an intent opens, until the app takes it. */
  @JvmStatic
  fun newIntent(intent: Intent) {
    val url = intent.data?.toString() ?: return
    if (intent.action == Intent.ACTION_VIEW) synchronized(sentUrls) { sentUrls.add(url) }
  }

  /** The URLs kept since the last call. */
  fun takeSentUrls(): List<String> = synchronized(sentUrls) { sentUrls.toList().also { sentUrls.clear() } }
}
