package expo.modules.bloomreaderandroid

import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner

/**
 * Tells whether any of the app is on the screen, while it is started: once as it starts, and then at each change. The
 * app stays visible under a dialog of Android's, such as a permission request, which only pauses the activity.
 * @param owner The app's process (ProcessLifecycleOwner), which Segment's analytics-android follows too. Tests give
 * another. Start and stop this on the main thread, as `owner` requires.
 */
class AppVisibility(private val owner: LifecycleOwner, private val report: (visible: Boolean) -> Unit) :
  DefaultLifecycleObserver {
  fun start() {
    // A new observer hears onStart at once when the app is visible, but nothing when it is not.
    if (!owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) report(false)
    owner.lifecycle.addObserver(this)
  }

  fun stop() = owner.lifecycle.removeObserver(this)

  override fun onStart(owner: LifecycleOwner) = report(true)

  override fun onStop(owner: LifecycleOwner) = report(false)
}
