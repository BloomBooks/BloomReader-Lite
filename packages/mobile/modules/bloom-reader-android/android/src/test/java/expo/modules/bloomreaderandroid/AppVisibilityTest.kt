package expo.modules.bloomreaderandroid

import androidx.lifecycle.Lifecycle.Event
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import org.junit.Assert.assertEquals
import org.junit.Test

class AppVisibilityTest {
  private val process = object : LifecycleOwner {
    override val lifecycle = LifecycleRegistry.createUnsafe(this)
  }
  private val reports = mutableListOf<Boolean>()
  private val visibility = AppVisibility(process) { reports.add(it) }

  private fun happen(vararg events: Event) = events.forEach { process.lifecycle.handleLifecycleEvent(it) }

  @Test
  fun `a visible app is reported at once`() {
    happen(Event.ON_CREATE, Event.ON_START, Event.ON_RESUME)
    visibility.start()
    assertEquals(listOf(true), reports)
  }

  @Test
  fun `an app that has already left the screen is reported at once, and again when it returns`() {
    happen(Event.ON_CREATE, Event.ON_START, Event.ON_STOP)
    visibility.start()
    happen(Event.ON_START)
    assertEquals(listOf(false, true), reports)
  }

  @Test
  fun `a dialog over the app, which only pauses it, reports nothing`() {
    happen(Event.ON_CREATE, Event.ON_START, Event.ON_RESUME)
    visibility.start()
    happen(Event.ON_PAUSE, Event.ON_RESUME)
    assertEquals(listOf(true), reports)
  }

  @Test
  fun `leaving the screen and returning are each reported, until it stops`() {
    happen(Event.ON_CREATE, Event.ON_START, Event.ON_RESUME)
    visibility.start()
    happen(Event.ON_PAUSE, Event.ON_STOP, Event.ON_START, Event.ON_RESUME)
    visibility.stop()
    happen(Event.ON_PAUSE, Event.ON_STOP)
    assertEquals(listOf(true, false, true), reports)
  }
}
