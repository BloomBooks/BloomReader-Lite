import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { uuid as expoUuid } from "expo";
import { AppState, Dimensions, Platform, ToastAndroid } from "react-native";
import { appVersion } from "../util/appVersion";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import { deviceDetails } from "../util/deviceDetails";
import { createAnalyticsClient, setAnalyticsClient, track, trackWithLocation } from "./analytics";
import { createEventQueue } from "./eventQueue";
import { createQueueFiles } from "./queueFiles";
import {
    AnalyticsEvent,
    AppBuild,
    applicationLaunched,
    installAttributed,
    lifecycleEvent,
    visibilityEvent,
} from "./events";
import { createReadingReport } from "bloom-reader-shared/analytics/readingReport";
import { createLocationAnalytics, LocationAnalytics } from "./location";
import { locationDevice } from "./locationDevice";
import { postBatch, segmentBatch, WRITE_KEYS, writeKeyFor } from "./segment";
import { createStatsId } from "./statsId";
import { statsIdDevice } from "./statsIdDevice";
import { analyticsTestMode, TEST_MODE_MESSAGE } from "./testMode";

const ANONYMOUS_ID_KEY = "bloomreader.analytics.anonymousId";
// The version and build of the last start, from which the lifecycle events tell an install or an update.
const LAST_RUN_KEY = "bloomreader.analytics.lastRun";

/**
 * Bloom Player's analytics events, and the reading progress that goes when a book closes, each with the location, as
 * the existing Bloom Reader sends them.
 */
export const readingReport = createReadingReport({ storage: AsyncStorage, track: trackWithLocation });

/** The project and device that analytics events name, the existing Bloom Reader's "Stats ID". */
export const statsId = createStatsId(statsIdDevice());

/** The location in analytics events, and the requests for it; set as analytics starts on Android. */
let location: LocationAnalytics | undefined;

/**
 * Starts sending the existing Bloom Reader's analytics events, as it starts: the Stats ID's identify and group calls,
 * the lifecycle events that Segment's library sends for it, "Install Attributed" on the first start, and the reading
 * report that a book left unsent when the app last stopped. Events wait in a queue in a file while the phone is
 * offline (see createQueueFiles). In test mode it shows the existing Bloom Reader's toast "Using Test Analytics", and in Firebase Test Lab it
 * sends nothing (see analyticsTestMode). Only on Android, as the existing Bloom Reader is an Android app; elsewhere
 * `track` does nothing.
 */
export function startAnalytics(): void {
    if (Platform.OS !== "android") return;
    const { writeKey: key, testMode, optedOut, queueKey } = analyticsTestMode(writeKey(), {
        inFirebaseTestLab: () => bloomReaderAndroid?.inFirebaseTestLab() ?? false,
        bloomFolderFileExists: (name) => bloomReaderAndroid?.oldBloomFolderFileExists(name) ?? false,
    });
    // A native toast, because analytics start before the book list's page can show the backend's messages.
    if (testMode) ToastAndroid.show(TEST_MODE_MESSAGE, ToastAndroid.SHORT);
    const locationAnalytics = createLocationAnalytics(locationDevice());
    location = locationAnalytics;
    if (optedOut) return;
    const current: AppBuild = { version: appVersion(), build: bloomReaderAndroid?.versionCode() ?? "" };
    const anonymousId = loadAnonymousId();
    const contextFor = analyticsContext();
    const queue = createEventQueue({
        storage: createQueueFiles(),
        storageKey: queueKey,
        send: async (batch) =>
            postBatch(fetch, key, segmentBatch(batch, await anonymousId, contextFor, new Date())),
    });
    setAnalyticsClient(
        createAnalyticsClient({
            queue,
            newId: uuid,
            build: current,
            locationProperties: locationAnalytics.properties,
        })
    );

    // The Stats ID first, so that the start's events name it, as Segment's library names the user that it kept.
    const startReported = statsId
        .setUp()
        .catch((e) => console.warn("Could not set up the Stats ID.", e))
        .then(() => {
            const reported = reportStart(current);
            readingReport.sendPending();
            return reported;
        })
        .catch((e) => console.warn("Could not report the app's start.", e));
    reportVisibility(startReported);

    AppState.addEventListener("change", readingReport.appStateChanged);
}

/**
 * Reports each time that the app leaves the screen or comes back to it, as Segment's library does, which counts a
 * dialog of Android's over the app as neither. The start reports the app as opened, so changes that come before it has
 * wait until it has.
 */
function reportVisibility(startReported: Promise<void>): void {
    let wasVisible = true;
    bloomReaderAndroid?.addListener("onAppVisibility", ({ visible }) => {
        if (visible !== wasVisible) startReported.then(() => send(visibilityEvent(visible)));
        wasVisible = visible;
    });
}

const send = ([event, properties]: AnalyticsEvent) => track(event, properties);

/** The app's package name, such as "org.sil.bloom.reader.preview". */
const appId = (): string => bloomReaderAndroid?.packageName() ?? Constants.expoConfig?.android?.package ?? "";

/** The Segment source that this build's events go to, before the switches of test mode (see analyticsTestMode). */
function writeKey(): string {
    const releaseChannel: unknown = Constants.expoConfig?.extra?.releaseChannel;
    return writeKeyFor(typeof releaseChannel === "string" ? releaseChannel : undefined, __DEV__, appId());
}

/**
 * What the existing Bloom Reader does about location as its book list starts: it keeps the location current, and once
 * per installation asks for the permission or for the location service to be turned on (see location.ts). It shows
 * alerts, so the app calls it once it shows its screen. Only on Android.
 */
export function requestLocationAccess(): void {
    location?.requestAccess().catch((e) => console.warn("Could not request the device's location.", e));
}

/**
 * Whether the drawer has "Check Location Analytics": in the builds whose events go to the test source, as the existing
 * Bloom Reader has the item in its debug builds and alpha flavor, which are the builds that it sends there. Only on
 * Android, where analytics run.
 */
export function showsLocationCheck(): boolean {
    return location !== undefined && writeKey() === WRITE_KEYS.test;
}

/** The drawer's "Check Location Analytics" (see location.ts). */
export async function checkLocationAnalytics(): Promise<void> {
    await location?.check();
}

async function reportStart(current: AppBuild): Promise<void> {
    let previous: AppBuild | null = null;
    try {
        const json = await AsyncStorage.getItem(LAST_RUN_KEY);
        if (json) previous = JSON.parse(json);
    } catch (e) {
        console.warn("Could not read the app's last version.", e);
    }
    const lifecycle = lifecycleEvent(previous, current);
    if (lifecycle) send(lifecycle);
    send(applicationLaunched(current));
    if (!previous) await trackWithLocation(...installAttributed(bloomReaderAndroid?.installer()));
    await AsyncStorage.setItem(LAST_RUN_KEY, JSON.stringify(current));
}

/**
 * The id that the events of this installation share, as Segment's library gives each installation: random, kept
 * until the app is uninstalled, and tied to nothing else.
 */
async function loadAnonymousId(): Promise<string> {
    const saved = await AsyncStorage.getItem(ANONYMOUS_ID_KEY).catch(() => null);
    if (saved) return saved;
    const id = uuid();
    await AsyncStorage.setItem(ANONYMOUS_ID_KEY, id).catch((e) =>
        console.warn("Could not save the analytics id.", e)
    );
    return id;
}

/** A random (version 4) UUID, which Expo makes natively. */
const uuid = (): string => expoUuid.v4();

/**
 * The context that each event carries, as Segment's library sends it for the existing Bloom Reader: the app, the
 * operating system, the device's make and model, the screen, the locale and time zone, and the existing Bloom Reader's
 * `majorMinor` (such as "3.4"), for an event made by the given build. Unlike Segment's library, it carries no device id,
 * network or carrier, and its `library`, the sender of the event, is this app.
 */
function analyticsContext(): (build: AppBuild) => Record<string, unknown> {
    const device = deviceDetails();
    const screen = Dimensions.get("screen");
    const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions();
    const name = Constants.expoConfig?.name ?? "";
    const namespace = appId();
    return ({ version, build }) => ({
        app: { name, version, build, namespace },
        os: { name: device.osName, version: device.osVersion },
        device: { manufacturer: device.manufacturer, model: device.model, type: "android" },
        screen: {
            width: Math.round(screen.width * screen.scale),
            height: Math.round(screen.height * screen.scale),
            density: screen.scale,
        },
        locale,
        timezone: timeZone,
        library: { name, version },
        majorMinor: version.split(".").slice(0, 2).join("."),
    });
}
