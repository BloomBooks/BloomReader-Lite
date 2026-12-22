package expo.modules.bloomreaderandroid

/**
 * How the app's activity last started. MainActivity.onCreate sets `recreated`, through the config plugin
 * plugins/withActivityRecreated.js, because MainActivity hands null to super.onCreate and so no listener sees the
 * saved state.
 */
object ActivityStart {
  /** Whether Android recreated the activity from its saved state, as after it ended the process in the background. */
  @JvmStatic
  var recreated = false
}
