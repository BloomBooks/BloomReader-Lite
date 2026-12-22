import { expect, test } from "vite-plus/test";
import { WRITE_KEYS } from "./segment";
import { analyticsTestMode, EVENT_QUEUE_KEY, TestModeDevice } from "./testMode";

const device = (overrides: Partial<TestModeDevice> = {}): TestModeDevice => ({
    inFirebaseTestLab: () => false,
    bloomFolderFileExists: () => false,
    ...overrides,
});

test("a release build sends to its own source, outside test mode", () => {
    expect(analyticsTestMode(WRITE_KEYS.release, device())).toEqual({
        writeKey: WRITE_KEYS.release,
        testMode: false,
        optedOut: false,
        queueKey: EVENT_QUEUE_KEY,
    });
});

test("a build that sends to the test source is in test mode", () => {
    expect(analyticsTestMode(WRITE_KEYS.test, device())).toMatchObject({ testMode: true, optedOut: false });
});

test.each(["UseTestAnalytics", "useTestAnalytics", "usetestanalytics"])(
    "a %s file in the Bloom folder sends a release build's events to the test source, as in the existing Bloom Reader",
    (name) => {
        const mode = analyticsTestMode(
            WRITE_KEYS.release,
            device({ bloomFolderFileExists: (file) => file === name })
        );
        expect(mode).toMatchObject({ writeKey: WRITE_KEYS.test, testMode: true, optedOut: false });
    }
);

test("in Firebase Test Lab, a release build is in test mode and sends nothing", () => {
    expect(analyticsTestMode(WRITE_KEYS.beta, device({ inFirebaseTestLab: () => true }))).toMatchObject({
        writeKey: WRITE_KEYS.test,
        testMode: true,
        optedOut: true,
    });
});

test("the events that a UseTestAnalytics file sends to the test source wait apart from the build's own", () => {
    const testFile = device({ bloomFolderFileExists: (file) => file === "UseTestAnalytics" });
    const testQueue = analyticsTestMode(WRITE_KEYS.release, testFile).queueKey;
    expect(testQueue).not.toBe(EVENT_QUEUE_KEY);
    // A build whose own source is the test source keeps its events where they always were.
    expect(analyticsTestMode(WRITE_KEYS.test, testFile).queueKey).toBe(EVENT_QUEUE_KEY);
});
