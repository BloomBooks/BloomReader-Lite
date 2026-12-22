import { describe, expect, test, vi } from "vite-plus/test";
import {
    betterLocation,
    createLocationAnalytics,
    LocationDevice,
    locationProperties,
    locationMessage,
    ProviderLocation,
    REQUESTED_LOCATION_KEY,
    REQUESTED_TURN_ON_GPS_KEY,
} from "./location";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const at = (provider: string, overrides: Partial<ProviderLocation> = {}): ProviderLocation => ({
    provider,
    source: provider,
    latitude: 10,
    longitude: 20,
    accuracy: 50,
    time: 1_000_000,
    ageMs: MINUTE,
    ...overrides,
});

describe("betterLocation, as the existing Bloom Reader's getBestLocation", () => {
    test("a recent location beats one older than 100 minutes, whatever their accuracy", () => {
        const old = at("gps", { ageMs: 101 * MINUTE, accuracy: 1 });
        const recent = at("network", { accuracy: 500 });
        expect(betterLocation(old, recent)).toBe(recent);
        expect(betterLocation(recent, old)).toBe(recent);
    });

    test("of two old locations the later wins", () => {
        const earlier = at("gps", { ageMs: 200 * MINUTE, time: 1 });
        const later = at("network", { ageMs: 150 * MINUTE, time: 2 });
        expect(betterLocation(earlier, later)).toBe(later);
        expect(betterLocation(later, earlier)).toBe(later);
    });

    test("of two recent locations the more accurate wins; 100 minutes still counts as recent", () => {
        const rough = at("network", { accuracy: 500 });
        const fine = at("gps", { accuracy: 5, ageMs: 100 * MINUTE });
        expect(betterLocation(rough, fine)).toBe(fine);
        expect(betterLocation(fine, rough)).toBe(fine);
    });
});

describe("locationProperties, as the existing Bloom Reader's ReportAnalyticsTask adds them", () => {
    test("without permission, the source is denied", () => {
        expect(locationProperties(null)).toEqual({ locationSource: "denied" });
    });

    test("with permission but no known location, the source is failed", () => {
        expect(locationProperties([])).toEqual({ locationSource: "failed" });
    });

    test("each of gps, network and passive is named, other providers only compete, and the best is the location", () => {
        const gps = at("gps", { latitude: 1.5, longitude: 2.5, accuracy: 8, ageMs: 3 * DAY + 5 });
        const passive = at("passive", { source: "network", latitude: 3, longitude: 4, accuracy: 40 });
        const fused = at("fused", { latitude: 5, longitude: 6, accuracy: 3 });
        expect(locationProperties([gps, passive, fused])).toEqual({
            gps_latitude: 1.5,
            gps_longitude: 2.5,
            gps_locationAgeDays: 3,
            gps_locationAccuracy: 8,
            passive_latitude: 3,
            passive_longitude: 4,
            passive_locationAgeDays: 0,
            passive_locationAccuracy: 40,
            latitude: 5,
            longitude: 6,
            locationSource: "fused",
            locationAgeDays: 0,
            locationAccuracy: 3,
        });
    });

    test("the source is the provider that found the best location", () => {
        expect(locationProperties([at("passive", { source: "gps" })]).locationSource).toBe("gps");
    });
});

/** A fake device whose alerts are answered by pressing the given button index (undefined: touched outside). */
function fakeDevice({
    permitted = false,
    enabled = true,
    answer = undefined as number | undefined,
    locations = [] as ProviderLocation[],
} = {}) {
    const stored = new Map<string, string>();
    const asked: { title: string; message: string; buttons: string[] }[] = [];
    const tracked: [string, Record<string, unknown>][] = [];
    const device: LocationDevice & { permitted: boolean } = {
        permitted,
        hasPermission: async () => device.permitted,
        requestPermission: vi.fn(async () => {}),
        isLocationEnabled: async () => enabled,
        lastKnownLocations: () => locations,
        keepLocationCurrent: vi.fn(),
        openLocationSettings: vi.fn(),
        ask: async (title, message, buttons) => {
            asked.push({ title, message, buttons });
            return answer;
        },
        text: (id) => `[${id}]`,
        track: (event, properties) => {
            tracked.push([event, properties]);
        },
        storage: {
            getItem: async (key) => stored.get(key) ?? null,
            setItem: async (key, value) => {
                stored.set(key, value);
            },
        },
    };
    return { device, stored, asked, tracked };
}

describe("properties", () => {
    test("reads the locations only with permission", async () => {
        const { device } = fakeDevice({ locations: [at("gps")] });
        const location = createLocationAnalytics(device);
        expect(await location.properties()).toEqual({ locationSource: "denied" });
        device.permitted = true;
        expect((await location.properties()).locationSource).toBe("gps");
    });

    test("an event still goes, without a location, when the location cannot be read", async () => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        const { device } = fakeDevice({ permitted: true });
        device.lastKnownLocations = () => {
            throw new Error("no location manager");
        };
        expect(await createLocationAnalytics(device).properties()).toEqual({ locationSource: "failed" });
    });
});

describe("requestAccess, as the existing Bloom Reader asks as it starts", () => {
    test("without permission, it explains with Share location, and asks the system when Allow is pressed", async () => {
        const { device, asked } = fakeDevice({ answer: 1 });
        await createLocationAnalytics(device).requestAccess();
        expect(asked).toEqual([
            { title: "[share_location]", message: "[request_location]", buttons: ["[dont_allow]", "[allow]"] },
        ]);
        expect(device.requestPermission).toHaveBeenCalledOnce();
        expect(device.keepLocationCurrent).not.toHaveBeenCalled();
    });

    test("it asks the system too when the alert is closed by a touch outside it, but not after Don't Allow", async () => {
        const outside = fakeDevice({ answer: undefined });
        await createLocationAnalytics(outside.device).requestAccess();
        expect(outside.device.requestPermission).toHaveBeenCalledOnce();

        const refused = fakeDevice({ answer: 0 });
        await createLocationAnalytics(refused.device).requestAccess();
        expect(refused.device.requestPermission).not.toHaveBeenCalled();
    });

    test("Share location shows once per installation", async () => {
        const { device, asked, stored } = fakeDevice({ answer: 0 });
        const location = createLocationAnalytics(device);
        await location.requestAccess();
        await location.requestAccess();
        expect(asked).toHaveLength(1);
        expect(stored.get(REQUESTED_LOCATION_KEY)).toBe("true");
    });

    test("with permission and the location service on, it asks nothing and keeps the location current", async () => {
        const { device, asked } = fakeDevice({ permitted: true });
        await createLocationAnalytics(device).requestAccess();
        expect(asked).toEqual([]);
        expect(device.keepLocationCurrent).toHaveBeenCalledOnce();
    });

    test("with permission and the service off, OK opens the location settings and requestGps says granted", async () => {
        const { device, asked, tracked } = fakeDevice({ permitted: true, enabled: false, answer: 1 });
        await createLocationAnalytics(device).requestAccess();
        expect(asked).toEqual([
            { title: "[turn_on_location]", message: "[request_gps]", buttons: ["[cancel]", "[ok]"] },
        ]);
        expect(device.openLocationSettings).toHaveBeenCalledOnce();
        expect(tracked).toEqual([["requestGps", { granted: true }]]);
    });

    test("Turn on Location shows once per installation, and Cancel sends requestGps not granted", async () => {
        const { device, asked, tracked, stored } = fakeDevice({ permitted: true, enabled: false, answer: 0 });
        const location = createLocationAnalytics(device);
        await location.requestAccess();
        await location.requestAccess();
        expect(asked).toHaveLength(1);
        expect(device.openLocationSettings).not.toHaveBeenCalled();
        expect(tracked).toEqual([["requestGps", { granted: false }]]);
        expect(stored.get(REQUESTED_TURN_ON_GPS_KEY)).toBe("true");
    });

    test("a permission granted at the first alert does not bring the second alert in the same start", async () => {
        const { device, asked } = fakeDevice({ enabled: false, answer: 1 });
        device.requestPermission = vi.fn(async () => {
            device.permitted = true;
        });
        await createLocationAnalytics(device).requestAccess();
        expect(asked.map((a) => a.title)).toEqual(["[share_location]"]);
    });
});

describe("Check Location Analytics", () => {
    test("the message gives the best location as the existing Bloom Reader writes it, numbers as Java writes them", () => {
        expect(
            locationMessage(at("network", { source: "gps", latitude: 5, longitude: -0.25, accuracy: 12, ageMs: 2 * DAY }))
        ).toBe(
            "Bloom Reader will include location information in analytics reports. Current location is " +
                "(5.0, -0.25) from provider gps with age 2 days and accuracy 12.0m"
        );
        expect(locationMessage(undefined)).toBe(
            "Bloom Reader will include location information in analytics reports. Current location is unknown"
        );
    });

    test("with permission and the service on, it shows the location that events carry, with OK", async () => {
        const rough = at("network", { accuracy: 500, latitude: 1 });
        const fine = at("gps", { accuracy: 5, latitude: 2 });
        const { device, asked } = fakeDevice({ permitted: true, locations: [rough, fine] });
        await createLocationAnalytics(device).check();
        expect(asked).toEqual([{ title: "[share_location]", message: locationMessage(fine), buttons: ["OK"] }]);
    });

    test("without permission, it asks the system, and shows nothing", async () => {
        const { device, asked } = fakeDevice({ answer: 1 });
        await createLocationAnalytics(device).check();
        expect(device.requestPermission).toHaveBeenCalledOnce();
        expect(asked).toEqual([]);
    });

    test("with the service off, it opens the location settings, and shows nothing", async () => {
        const { device, asked } = fakeDevice({ permitted: true, enabled: false });
        await createLocationAnalytics(device).check();
        expect(device.openLocationSettings).toHaveBeenCalledOnce();
        expect(asked).toEqual([]);
    });
});
