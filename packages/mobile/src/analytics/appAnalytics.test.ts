import { afterEach, expect, test, vi } from "vite-plus/test";

const { platform, addEventListener, stored, showToast, native } = vi.hoisted(() => ({
    platform: { OS: "android", Version: 33, constants: { Manufacturer: "Google", Model: "Pixel", Release: "13" } },
    addEventListener: vi.fn(),
    stored: new Map<string, string>(),
    showToast: vi.fn(),
    // modules/bloom-reader-android, which the tests have only where they give it.
    native: { module: null as null | Record<string, (...args: never[]) => unknown> },
}));
const EXISTING_ID = "org.sil.bloom.reader";
const PREVIEW_ID = "org.sil.bloom.reader.preview";
const nativeModule = {
    inFirebaseTestLab: () => false,
    oldBloomFolderFileExists: () => false,
    versionCode: () => "",
    installer: () => undefined,
    packageName: () => PREVIEW_ID,
    addListener: () => {},
};

vi.mock("expo", () => ({ requireOptionalNativeModule: () => null }));
vi.mock("../util/bloomReaderAndroid", () => ({
    get bloomReaderAndroid() {
        return native.module;
    },
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { name: "Bloom Reader", extra: {} } } }));
vi.mock("expo", () => ({ uuid: { v4: () => Math.random().toString(36).slice(2) } }));
vi.mock("react-native", () => ({
    Platform: platform,
    AppState: { currentState: "active", addEventListener },
    ToastAndroid: { show: showToast, SHORT: 0 },
    Dimensions: { get: () => ({ width: 400, height: 800, scale: 2 }) },
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
    default: {
        getItem: async (key: string) => stored.get(key) ?? null,
        setItem: async (key: string, value: string) => {
            stored.set(key, value);
        },
        removeItem: async (key: string) => {
            stored.delete(key);
        },
    },
}));
vi.mock("../util/appVersion", () => ({ appVersion: () => "0.2.0" }));
// The queue kept with the other stored values, in place of its file (see queueFiles.test.ts).
vi.mock("./queueFiles", () => ({
    createQueueFiles: () => ({
        getItem: async (key: string) => stored.get(key) ?? null,
        setItem: async (key: string, value: string) => {
            stored.set(key, value);
        },
    }),
}));
// The Stats ID kept with the other stored values, without a Bloom folder.
vi.mock("./statsIdDevice", async () => {
    const { identify } = await import("./analytics");
    return {
        statsIdDevice: () => ({
            storage: {
                getItem: async (key: string) => stored.get(key) ?? null,
                setItem: async (key: string, value: string) => {
                    stored.set(key, value);
                },
            },
            canReadBloomFolder: async () => false,
            deviceIdFileVisible: () => false,
            readDeviceIdFile: async () => undefined,
            showToast: () => {},
            identify: ({ project, device }: { project: string; device: string }) => identify(project, device),
        }),
    };
});
// A device without location permission, so that events that carry the location say it was denied.
vi.mock("./locationDevice", () => ({
    locationDevice: () => ({
        hasPermission: async () => false,
        requestPermission: async () => {},
        isLocationEnabled: () => true,
        lastKnownLocations: () => [],
        keepLocationCurrent: () => {},
        openLocationSettings: () => {},
        ask: async () => undefined,
        text: (id: string) => id,
        track: () => {},
        storage: { getItem: async () => "true", setItem: async () => {} },
    }),
}));

const { readingReport, showsLocationCheck, startAnalytics } = await import("./appAnalytics");
const { sendAllEvents, setAnalyticsClient } = await import("./analytics");

afterEach(() => {
    native.module = null;
    showToast.mockReset();
    setAnalyticsClient(undefined);
    stored.clear();
    addEventListener.mockReset();
    vi.unstubAllGlobals();
});

/** Takes the place of the analytics service, and gives the messages that it receives. */
function collectMessages() {
    const messages: {
        type: string;
        event: string;
        properties: Record<string, unknown>;
        userId?: string;
        groupId?: string;
    }[] = [];
    vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, init: RequestInit) => {
            messages.push(...JSON.parse(String(init.body)).batch);
            return new Response(null, { status: 200 });
        })
    );
    return messages;
}

/** Waits until the start has queued its events. */
const startReported = () => vi.waitFor(() => expect(stored.get("bloomreader.analytics.lastRun")).toBeDefined());

/** Waits until events that wait only for the reported start are queued. */
const eventsQueued = () => new Promise((resolve) => setTimeout(resolve));

test("on iOS, analytics does not start, so nothing is sent, and the drawer hears that nothing waits", async () => {
    platform.OS = "ios";
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    startAnalytics();

    expect(await sendAllEvents()).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
    expect(addEventListener).not.toHaveBeenCalled();
});

test("on Android, the first start sends Application Installed, Application Opened and Install Attributed", async () => {
    platform.OS = "android";
    vi.stubGlobal("__DEV__", false);
    const bodies: string[] = [];
    vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, init: RequestInit) => {
            bodies.push(String(init.body));
            return new Response(null, { status: 200 });
        })
    );
    startAnalytics();
    await startReported();

    expect(await sendAllEvents()).toBe(true);
    const events = bodies.flatMap((b) => JSON.parse(b).batch.map((m: { event: string }) => m.event));
    expect(events).toEqual(["Application Installed", "Application Opened", "Install Attributed"]);
    const context = JSON.parse(bodies[0]).batch[0].context;
    expect(context.app).toMatchObject({ version: "0.2.0", build: "" });
    expect(context.majorMinor).toBe("0.2");
    expect(context.library).toEqual({ name: "Bloom Reader", version: "0.2.0" });
    // No device id, network or carrier.
    expect(context.device).toEqual({ manufacturer: "Google", model: "Pixel", type: "android" });
    expect(context).not.toHaveProperty("network");
    expect(addEventListener).toHaveBeenCalledWith("change", expect.any(Function));
});

test("the app leaving the screen and returning are sent as Application Backgrounded and Application Opened, and React Native's AppState sends nothing", async () => {
    platform.OS = "android";
    vi.stubGlobal("__DEV__", false);
    const messages = collectMessages();
    const addNativeListener = vi.fn();
    native.module = { ...nativeModule, addListener: addNativeListener };
    startAnalytics();
    await startReported();
    expect(addNativeListener).toHaveBeenCalledWith("onAppVisibility", expect.any(Function));
    const appVisible = (visible: boolean) => addNativeListener.mock.calls[0][1]({ visible });
    const appState = (state: string) => addEventListener.mock.calls.forEach(([, changed]) => changed(state));

    // The module says at once that the app is visible, which the start has already reported.
    appVisible(true);
    // A permission dialog over the app.
    appState("background");
    appState("active");
    appVisible(false);
    appVisible(true);
    await eventsQueued();

    expect(await sendAllEvents()).toBe(true);
    expect(messages.slice(3).map(({ event, properties }) => [event, properties])).toEqual([
        ["Application Backgrounded", {}],
        ["Application Opened", { from_background: true }],
    ]);
});

test("leaving the screen and returning before the start is reported are sent after the start's events", async () => {
    platform.OS = "android";
    vi.stubGlobal("__DEV__", false);
    const messages = collectMessages();
    const addNativeListener = vi.fn();
    native.module = { ...nativeModule, addListener: addNativeListener };
    startAnalytics();
    // At once, while the start still reads what the phone has stored.
    const appVisible = (visible: boolean) => addNativeListener.mock.calls[0][1]({ visible });
    appVisible(false);
    appVisible(true);
    await startReported();
    await eventsQueued();

    expect(await sendAllEvents()).toBe(true);
    expect(messages.map(({ event }) => event)).toEqual([
        "Application Installed",
        "Application Opened",
        "Install Attributed",
        "Application Backgrounded",
        "Application Opened",
    ]);
});

test("Install Attributed carries the location, as in the existing Bloom Reader, and the lifecycle events do not", async () => {
    platform.OS = "android";
    vi.stubGlobal("__DEV__", false);
    const messages = collectMessages();
    startAnalytics();
    await startReported();

    expect(await sendAllEvents()).toBe(true);
    const properties = Object.fromEntries(messages.map((m) => [m.event, m.properties]));
    expect(properties["Install Attributed"]).toMatchObject({ locationSource: "denied" });
    expect(properties["Application Installed"]).not.toHaveProperty("locationSource");
    expect(properties["Application Opened"]).not.toHaveProperty("locationSource");
});

test("Bloom Player's events carry the location, as in the existing Bloom Reader", async () => {
    platform.OS = "android";
    vi.stubGlobal("__DEV__", false);
    const messages = collectMessages();
    startAnalytics();
    await startReported();
    readingReport.send("BookOrShelf opened", { title: "Moon" });
    await vi.waitFor(() => expect(stored.get("bloomreader.analytics.queue")).toContain("BookOrShelf opened"));

    expect(await sendAllEvents()).toBe(true);
    expect(messages.find((m) => m.event === "BookOrShelf opened")?.properties).toEqual({
        title: "Moon",
        locationSource: "denied",
    });
});

test("with a stored Stats ID, each start first identifies the device, and the start's events name it", async () => {
    platform.OS = "android";
    vi.stubGlobal("__DEV__", false);
    stored.set("bloomreader.analytics.statsId", JSON.stringify({ project: "Ghana", device: "tab-7" }));
    const messages = collectMessages();
    startAnalytics();
    await startReported();

    expect(await sendAllEvents()).toBe(true);
    expect(messages.map(({ type, event, userId, groupId }) => [type, event ?? groupId, userId])).toEqual([
        ["identify", undefined, "Ghana-tab-7"],
        ["group", "Ghana", "Ghana-tab-7"],
        ["track", "Application Installed", "Ghana-tab-7"],
        ["track", "Application Opened", "Ghana-tab-7"],
        ["track", "Install Attributed", "Ghana-tab-7"],
    ]);
});

test.each([
    [undefined, true, EXISTING_ID, true],
    ["alpha", false, EXISTING_ID, true],
    ["developer", false, EXISTING_ID, true],
    ["beta", false, EXISTING_ID, false],
    ["release", false, EXISTING_ID, false],
    ["beta", false, PREVIEW_ID, true],
    ["release", false, PREVIEW_ID, true],
])(
    "a build of channel %s (development bundle: %s) and app id %s has Check Location Analytics and shows Using Test Analytics as it starts: %s, as the existing Bloom Reader's test-analytics builds do",
    async (channel, dev, appId, shown) => {
        platform.OS = "android";
        native.module = { ...nativeModule, packageName: () => appId };
        vi.stubGlobal("__DEV__", dev);
        vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
        const extra = (await import("expo-constants")).default.expoConfig!.extra!;
        extra.releaseChannel = channel;
        try {
            startAnalytics();
            expect(showsLocationCheck()).toBe(shown);
            expect(showToast.mock.calls).toEqual(shown ? [["Using Test Analytics", 0]] : []);
            // The start goes on after this, and must not reach the next test.
            await startReported();
        } finally {
            delete extra.releaseChannel;
        }
    }
);

test("in Firebase Test Lab, a release build says Using Test Analytics and sends nothing, as the existing Bloom Reader opts out", async () => {
    platform.OS = "android";
    vi.stubGlobal("__DEV__", false);
    native.module = { ...nativeModule, packageName: () => EXISTING_ID, inFirebaseTestLab: () => true };
    const fetch = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const extra = (await import("expo-constants")).default.expoConfig!.extra!;
    extra.releaseChannel = "release";
    try {
        startAnalytics();
        readingReport.send("BookOrShelf opened", { title: "Moon" });
        expect(showToast).toHaveBeenCalledWith("Using Test Analytics", 0);
        expect(await sendAllEvents()).toBe(true);
        expect(fetch).not.toHaveBeenCalled();
        expect(stored.has("bloomreader.analytics.lastRun")).toBe(false);
    } finally {
        delete extra.releaseChannel;
    }
});
