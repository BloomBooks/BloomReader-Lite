const { withMainActivity } = require("expo/config-plugins");

const ACTIVITY_START = "expo.modules.bloomreaderandroid.ActivityStart";
const RECREATED = `${ACTIVITY_START}.recreated = savedInstanceState != null`;
const ON_NEW_INTENT = `
  override fun onNewIntent(intent: android.content.Intent) {
    ${ACTIVITY_START}.newIntent(intent)
    super.onNewIntent(intent)
  }
`;

/**
 * Makes MainActivity tell the module bloom-reader-android what no listener in the app can be sure to see:
 * - whether Android recreated the activity from its saved state (see src/reader/reopenBook.ts), because MainActivity
 *   passes null to super.onCreate, so neither Expo's activity listeners nor Android's activity callbacks see that state;
 * - each file that opens the app after its first (see src/host/sentFiles.ts), because Android gives the file to an
 *   activity that it has just recreated before React Native can pass it on.
 * @param {string} contents MainActivity.kt as expo prebuild writes it
 */
function recordActivityStart(contents) {
    if (contents.includes(RECREATED)) return contents;
    const onCreate = /^([ \t]*)super\.onCreate\(null\)$/m;
    if (!onCreate.test(contents)) {
        throw new Error("withActivityStart: no super.onCreate(null) line in MainActivity.kt");
    }
    const classStart = /^class MainActivity : ReactActivity\(\) \{\n/m;
    if (!classStart.test(contents) || contents.includes("fun onNewIntent")) {
        throw new Error("withActivityStart: no place for onNewIntent in MainActivity.kt");
    }
    return contents
        .replace(onCreate, (line, indent) => `${indent}${RECREATED}\n${line}`)
        .replace(classStart, (line) => `${line}${ON_NEW_INTENT.slice(1)}\n`);
}

function withActivityStart(config) {
    return withMainActivity(config, (config) => {
        config.modResults.contents = recordActivityStart(config.modResults.contents);
        return config;
    });
}
withActivityStart.recordActivityStart = recordActivityStart;
module.exports = withActivityStart;
