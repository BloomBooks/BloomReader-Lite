import AsyncStorage from "@react-native-async-storage/async-storage";
import { requireOptionalNativeModule } from "expo";
import Constants from "expo-constants";
import { AppState, Dimensions, Platform } from "react-native";
import { appVersion } from "../util/appVersion";
import { createAnalyticsClient, setAnalyticsClient, track } from "./analytics";
import { createEventQueue } from "./eventQueue";
import {
    AnalyticsEvent,
    AppBuild,
    applicationOpened,
    appStateEvent,
    installAttributed,
    lifecycleEvents,
} from "./events";
import { createReadingReport } from "./readingReport";
import { postBatch, segmentBatch, writeKeyFor } from "./segment";

// modules/install-info, which only Android has.
const installInfo = requireOptionalNativeModule<{
    packageName(): string;
    versionCode(): string;
    installer(): string | null;
}>("InstallInfo");

const QUEUE_KEY = "bloomreader.analytics.queue";
const ANONYMOUS_ID_KEY = "bloomreader.analytics.anonymousId";
// The version and build of the last start, from which the lifecycle events tell an install or an update.
const LAST_RUN_KEY = "bloomreader.analytics.lastRun";

/** Bloom Player's analytics events, and the reading progress that goes when a book closes. */
export const readingReport = createReadingReport({ storage: AsyncStorage, track });

/**
 * Starts sending the existing Bloom Reader's analytics events, as it starts: the lifecycle events that Segment's
 * library sends for it, "Install Attributed" on the first start, and the reading report that a book left unsent when
 * the app last stopped. Events wait in a queue in AsyncStorage while the phone is offline.
 */
export function startAnalytics(): void {
    const current: AppBuild = { version: appVersion(), build: installInfo?.versionCode() ?? "" };
    const context = analyticsContext(current);
    const releaseChannel: unknown = Constants.expoConfig?.extra?.releaseChannel;
    const writeKey = writeKeyFor(typeof releaseChannel === "string" ? releaseChannel : undefined, __DEV__);
    const anonymousId = loadAnonymousId();
    const queue = createEventQueue({
        storage: AsyncStorage,
        storageKey: QUEUE_KEY,
        send: async (batch) =>
            postBatch(fetch, writeKey, segmentBatch(batch, await anonymousId, context, new Date())),
    });
    setAnalyticsClient(createAnalyticsClient({ queue, newId: uuid }));

    reportStart(current).catch((e) => console.warn("Could not report the app's start.", e));
    readingReport.sendPending();

    let state: string = AppState.currentState ?? "unknown";
    AppState.addEventListener("change", (next) => {
        const event = appStateEvent(state, next, current);
        state = next;
        if (event) send(event);
    });
}

const send = ([event, properties]: AnalyticsEvent) => track(event, properties);

async function reportStart(current: AppBuild): Promise<void> {
    let previous: AppBuild | null = null;
    try {
        const json = await AsyncStorage.getItem(LAST_RUN_KEY);
        if (json) previous = JSON.parse(json);
    } catch (e) {
        console.warn("Could not read the app's last version.", e);
    }
    lifecycleEvents(previous, current).forEach(send);
    send(applicationOpened(false, current));
    if (!previous) send(installAttributed(installInfo?.installer()));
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

/** A random (version 4) UUID. */
function uuid(): string {
    const crypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
    if (crypto?.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = Math.floor(Math.random() * 16);
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
}

/**
 * The context that each event carries, as Segment's library sends it for the existing Bloom Reader: the app, the
 * operating system, the device's make and model, the screen, the locale and time zone, and the existing Bloom Reader's
 * `majorMinor` (such as "3.4"). Unlike Segment's library, it carries no device id, network or carrier.
 */
function analyticsContext(current: AppBuild): Record<string, unknown> {
    const constants = Platform.constants as { Manufacturer?: string; Model?: string; Release?: string };
    const screen = Dimensions.get("screen");
    const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions();
    return {
        app: {
            name: Constants.expoConfig?.name ?? "",
            version: current.version,
            build: current.build,
            namespace: installInfo?.packageName() ?? Constants.expoConfig?.android?.package ?? "",
        },
        os: {
            name: Platform.OS === "android" ? "Android" : Platform.OS,
            version: constants.Release ?? String(Platform.Version),
        },
        device: { manufacturer: constants.Manufacturer, model: constants.Model, type: Platform.OS },
        screen: {
            width: Math.round(screen.width * screen.scale),
            height: Math.round(screen.height * screen.scale),
            density: screen.scale,
        },
        locale,
        timezone: timeZone,
        library: { name: "bloom-reader-lite", version: current.version },
        majorMinor: current.version.split(".").slice(0, 2).join("."),
    };
}
