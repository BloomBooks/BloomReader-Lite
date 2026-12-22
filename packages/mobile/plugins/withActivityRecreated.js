const { withMainActivity } = require("expo/config-plugins");

const LINE = "expo.modules.bloomreaderandroid.ActivityStart.recreated = savedInstanceState != null";

/**
 * Makes MainActivity.onCreate record whether Android recreated the activity from its saved state, which the module
 * bloom-reader-android reports as `activityRecreated` (see src/reader/reopenBook.ts). MainActivity passes null to
 * super.onCreate, so neither Expo's activity listeners nor Android's activity callbacks see the saved state.
 * @param {string} contents MainActivity.kt as expo prebuild writes it
 */
function recordActivityRecreated(contents) {
    if (contents.includes(LINE)) return contents;
    const anchor = /^([ \t]*)super\.onCreate\(null\)$/m;
    if (!anchor.test(contents)) {
        throw new Error("withActivityRecreated: no super.onCreate(null) line in MainActivity.kt");
    }
    return contents.replace(anchor, (line, indent) => `${indent}${LINE}\n${line}`);
}

function withActivityRecreated(config) {
    return withMainActivity(config, (config) => {
        config.modResults.contents = recordActivityRecreated(config.modResults.contents);
        return config;
    });
}
withActivityRecreated.recordActivityRecreated = recordActivityRecreated;
module.exports = withActivityRecreated;
