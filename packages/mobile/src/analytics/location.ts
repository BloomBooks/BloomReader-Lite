import type { KeyValueStorage } from "bloom-reader-shared/util/keyValueStorage";
import type { AnalyticsEvent } from "./events";

/** The last location that one of Android's location providers knows. */
export type ProviderLocation = {
    /** The provider that was asked, such as "gps", "network" or "passive". */
    provider: string;
    /** The provider that found the location, which for "passive" may be "gps" or "network". */
    source: string;
    latitude: number;
    longitude: number;
    /** In metres. */
    accuracy: number;
    /** When it was found, in milliseconds since 1970. */
    time: number;
    /** How long ago it was found, in milliseconds, by the device's clock since it started. */
    ageMs: number;
};

/** What the location analytics needs from the device. Tests give it a fake. */
export type LocationDevice = {
    /** Whether the app may read the precise location (ACCESS_FINE_LOCATION), as the existing Bloom Reader asks. */
    hasPermission: () => Promise<boolean>;
    /** Shows the system's request for ACCESS_FINE_LOCATION. */
    requestPermission: () => Promise<void>;
    /** Whether the device's location service is on. */
    isLocationEnabled: () => Promise<boolean>;
    /** The last location that each of the device's providers knows, leaving out those that know none. */
    lastKnownLocations: () => ProviderLocation[];
    /** Asks the device for a location every hour, so that the last known location stays recent. */
    keepLocationCurrent: () => void;
    /** Opens the system's location settings. */
    openLocationSettings: () => void;
    /**
     * Shows an Android alert with the buttons in the order given, and resolves with the index of the button pressed, or
     * undefined when the alert was closed in another way, such as by a touch outside it or Back.
     */
    ask: (title: string, message: string, buttons: string[]) => Promise<number | undefined>;
    /** The text of one of the existing Bloom Reader's strings, in the UI language. */
    text: (id: LocationTextId) => string;
    track: (...event: AnalyticsEvent) => void;
    storage: KeyValueStorage;
};

export type LocationTextId =
    | "share_location"
    | "request_location"
    | "allow"
    | "dont_allow"
    | "turn_on_location"
    | "request_gps"
    | "ok"
    | "cancel";

/** As the existing Bloom Reader's settings name them: each alert at startup shows once per installation. */
export const REQUESTED_LOCATION_KEY = "bloomreader.analytics.requestedLocation";
export const REQUESTED_TURN_ON_GPS_KEY = "bloomreader.analytics.requestedTurnOnGps";

/** The providers whose locations each event names separately, as the existing Bloom Reader names them. */
const NAMED_PROVIDERS = ["gps", "network", "passive"];

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;

/** Whole days, as the existing Bloom Reader's ReportAnalyticsTask.locationAgeDays counts them. */
export const ageDays = (location: ProviderLocation) => Math.floor(location.ageMs / MS_PER_DAY);

/**
 * The better of two locations, as the existing Bloom Reader chooses (ReportAnalyticsTask.getBestLocation): one older
 * than 100 minutes loses to one that is not; of two old ones the later wins; of two recent ones the more accurate.
 */
export function betterLocation(a: ProviderLocation | undefined, b: ProviderLocation): ProviderLocation {
    if (!a) return b;
    const aIsOld = Math.floor(a.ageMs / MS_PER_MINUTE) > 100;
    const bIsOld = Math.floor(b.ageMs / MS_PER_MINUTE) > 100;
    if (aIsOld && !bIsOld) return b;
    if (bIsOld && !aIsOld) return a;
    if (aIsOld && bIsOld) return a.time < b.time ? b : a;
    return a.accuracy < b.accuracy ? a : b;
}

/**
 * The location properties that the existing Bloom Reader adds to an event (ReportAnalyticsTask): `locationSource`
 * "denied" without permission, "failed" when no provider knows a location, and otherwise the best location, with the
 * location that each of the gps, network and passive providers knows.
 * @param locations The providers' last locations, or null when the app may not read them.
 */
export function locationProperties(locations: ProviderLocation[] | null): Record<string, unknown> {
    if (!locations) return { locationSource: "denied" };
    const properties: Record<string, unknown> = {};
    let best: ProviderLocation | undefined;
    for (const location of locations) {
        best = betterLocation(best, location);
        if (NAMED_PROVIDERS.includes(location.provider)) {
            properties[`${location.provider}_latitude`] = location.latitude;
            properties[`${location.provider}_longitude`] = location.longitude;
            properties[`${location.provider}_locationAgeDays`] = ageDays(location);
            properties[`${location.provider}_locationAccuracy`] = location.accuracy;
        }
    }
    if (!best) return { ...properties, locationSource: "failed" };
    return {
        ...properties,
        latitude: best.latitude,
        longitude: best.longitude,
        locationSource: best.source,
        locationAgeDays: ageDays(best),
        locationAccuracy: best.accuracy,
    };
}

/** A number as Java writes a double or a float in a string, such as "12.0" for 12. */
const javaNumber = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/**
 * The message of "Check Location Analytics", in the existing Bloom Reader's English (MainActivity.showLocationMessage).
 * @param best The location that events carry, or undefined when no provider knows one.
 */
export function locationMessage(best: ProviderLocation | undefined): string {
    const where = best
        ? `(${javaNumber(best.latitude)}, ${javaNumber(best.longitude)}) from provider ${best.source}` +
          ` with age ${ageDays(best)} days and accuracy ${javaNumber(best.accuracy)}m`
        : "unknown";
    return `Bloom Reader will include location information in analytics reports. Current location is ${where}`;
}

/** The existing Bloom Reader's location analytics: its requests to the user, and the location in each event. */
export function createLocationAnalytics(d: LocationDevice) {
    const readLocations = async () => ((await d.hasPermission()) ? d.lastKnownLocations() : null);
    const once = async (key: string) => {
        if ((await d.storage.getItem(key)) !== null) return false;
        await d.storage.setItem(key, "true");
        return true;
    };

    return {
        /** The location properties to add to an event as it is sent. */
        async properties(): Promise<Record<string, unknown>> {
            try {
                return locationProperties(await readLocations());
            } catch (e) {
                console.warn("Could not read the device's location.", e);
                return { locationSource: "failed" };
            }
        },

        /**
         * What the existing Bloom Reader does about location as it starts (MainActivity.requestLocationAccess and
         * requestLocationUpdates). With permission, it keeps the location current. Once per installation, without
         * permission, it explains why it asks, and asks unless the user presses "Don't Allow". Once per installation,
         * with permission but with the location service off, it asks the user to turn the service on, opening the
         * location settings on OK, and sends `requestGps`. Both are decided from the state before either alert shows.
         */
        async requestAccess(): Promise<void> {
            const permitted = await d.hasPermission();
            if (permitted) d.keepLocationCurrent();
            const askPermission = !permitted && (await once(REQUESTED_LOCATION_KEY));
            const askTurnOn = permitted && !(await d.isLocationEnabled()) && (await once(REQUESTED_TURN_ON_GPS_KEY));
            if (askPermission) {
                const pressed = await d.ask(d.text("share_location"), d.text("request_location"), [
                    d.text("dont_allow"),
                    d.text("allow"),
                ]);
                // As in the existing Bloom Reader, the request follows however the alert closed, but Don't Allow.
                if (pressed !== 0) await d.requestPermission();
            }
            if (askTurnOn) {
                const pressed = await d.ask(d.text("turn_on_location"), d.text("request_gps"), [
                    d.text("cancel"),
                    d.text("ok"),
                ]);
                const granted = pressed === 1;
                if (granted) d.openLocationSettings();
                d.track("requestGps", { granted });
            }
        },

        /**
         * The drawer's "Check Location Analytics": with permission and the location service on, an alert shows the
         * location that events carry; without permission, the system's request; with the service off, the location
         * settings. As in the existing Bloom Reader, the alert does not follow the request or the settings; the user
         * chooses the item again.
         */
        async check(): Promise<void> {
            if (!(await d.hasPermission())) {
                await d.requestPermission();
                return;
            }
            if (!(await d.isLocationEnabled())) {
                d.openLocationSettings();
                return;
            }
            const best = d.lastKnownLocations().reduce<ProviderLocation | undefined>(betterLocation, undefined);
            // The existing Bloom Reader's "OK" here is not translated.
            await d.ask(d.text("share_location"), locationMessage(best), ["OK"]);
        },
    };
}

export type LocationAnalytics = ReturnType<typeof createLocationAnalytics>;
