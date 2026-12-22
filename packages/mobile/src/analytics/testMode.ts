import { WRITE_KEYS } from "./segment";

/** The names of the file in the `Bloom` folder that switches analytics to the test source, as the existing Bloom Reader looks for them. */
export const USE_TEST_ANALYTICS_FILES = ["UseTestAnalytics", "useTestAnalytics", "usetestanalytics"];

/** Where the build's own analytics events wait to be sent while the phone is offline. */
export const EVENT_QUEUE_KEY = "bloomreader.analytics.queue";

/** The existing Bloom Reader's toast at each start in test mode. */
export const TEST_MODE_MESSAGE = "Using Test Analytics";

/** What the analytics' test mode needs from the device. Tests give it a fake. */
export type TestModeDevice = {
    /** Whether the app runs in Firebase Test Lab, as Google Play's pre-launch report runs it. */
    inFirebaseTestLab: () => boolean;
    /** Whether a file of this name is in the `Bloom` folder at the root of the phone's shared storage. */
    bloomFolderFileExists: (name: string) => boolean;
};

/**
 * Where this start's analytics events go, as the existing Bloom Reader decides it (InTestModeForAnalytics): to the
 * test source in the builds that send there (`buildWriteKey`, see writeKeyFor), in Firebase Test Lab, and when the
 * `Bloom` folder has a `UseTestAnalytics` file; otherwise to the build's own source. In test mode the app shows "Using
 * Test Analytics" as it starts. In Firebase Test Lab nothing is sent at all (`optedOut`), as the existing Bloom Reader
 * opts out of Segment there, so that Google Play's pre-launch testing reaches no analytics.
 *
 * Events that a `UseTestAnalytics` file sends to the test source wait to be sent apart from the build's own
 * (`queueKey`), as Segment's library keeps a queue for each write key, so that adding or removing the file sends no
 * waiting event to the other source.
 */
export function analyticsTestMode(
    buildWriteKey: string,
    d: TestModeDevice
): { writeKey: string; testMode: boolean; optedOut: boolean; queueKey: string } {
    const optedOut = d.inFirebaseTestLab();
    const testMode =
        buildWriteKey === WRITE_KEYS.test || optedOut || USE_TEST_ANALYTICS_FILES.some(d.bloomFolderFileExists);
    const writeKey = testMode ? WRITE_KEYS.test : buildWriteKey;
    const queueKey = writeKey === buildWriteKey ? EVENT_QUEUE_KEY : `${EVENT_QUEUE_KEY}.test`;
    return { writeKey, testMode, optedOut, queueKey };
}
