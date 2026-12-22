import { expect, test } from "vite-plus/test";
import withActivityRecreated from "./withActivityRecreated.js";

const { recordActivityRecreated } = withActivityRecreated;

const MAIN_ACTIVITY = `class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    SplashScreenManager.registerOnActivity(this)
    super.onCreate(null)
  }
}`;

test("MainActivity records whether it was recreated before it hands null to super.onCreate, once", () => {
    const once = recordActivityRecreated(MAIN_ACTIVITY);
    expect(once).toContain(
        "    SplashScreenManager.registerOnActivity(this)\n" +
            "    expo.modules.bloomreaderandroid.ActivityStart.recreated = savedInstanceState != null\n" +
            "    super.onCreate(null)\n"
    );
    expect(recordActivityRecreated(once)).toBe(once);
});

test("a MainActivity without super.onCreate(null) stops the build", () => {
    expect(() => recordActivityRecreated(MAIN_ACTIVITY.replace("null", "savedInstanceState"))).toThrow(
        /super\.onCreate\(null\)/
    );
});
