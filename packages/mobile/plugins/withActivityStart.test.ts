import { expect, test } from "vite-plus/test";
import withActivityStart from "./withActivityStart.js";

const { recordActivityStart } = withActivityStart;

const MAIN_ACTIVITY = `class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    SplashScreenManager.registerOnActivity(this)
    super.onCreate(null)
  }
}`;

test("MainActivity records whether it was recreated before it hands null to super.onCreate, once", () => {
    const once = recordActivityStart(MAIN_ACTIVITY);
    expect(once).toContain(
        "    SplashScreenManager.registerOnActivity(this)\n" +
            "    expo.modules.bloomreaderandroid.ActivityStart.recreated = savedInstanceState != null\n" +
            "    super.onCreate(null)\n"
    );
    expect(recordActivityStart(once)).toBe(once);
});

test("MainActivity records each new intent before React Native gets it, once", () => {
    const once = recordActivityStart(MAIN_ACTIVITY);
    expect(once).toContain(
        "class MainActivity : ReactActivity() {\n" +
            "  override fun onNewIntent(intent: android.content.Intent) {\n" +
            "    expo.modules.bloomreaderandroid.ActivityStart.newIntent(intent)\n" +
            "    super.onNewIntent(intent)\n" +
            "  }\n"
    );
});

test("a MainActivity that has an onNewIntent of its own stops the build", () => {
    const own = MAIN_ACTIVITY.replace(/}$/, "  override fun onNewIntent(intent: Intent) {}\n}");
    expect(() => recordActivityStart(own)).toThrow(/onNewIntent/);
});

test("a MainActivity without super.onCreate(null) stops the build", () => {
    expect(() => recordActivityStart(MAIN_ACTIVITY.replace("null", "savedInstanceState"))).toThrow(
        /super\.onCreate\(null\)/
    );
});
