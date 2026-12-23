import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import type { Orientation } from "./readerScreen";

type Listener = () => void;

// Expo's values.
const UNKNOWN = 0;
const UPRIGHT = 1;
const SIDEWAYS = 4;
const LOCK = { any: 0, portrait: 3, landscape: 5 };

const { lockAsync, setHidden, screen } = vi.hoisted(() => ({
    lockAsync: vi.fn(async (_lock: number) => {}),
    setHidden: vi.fn((_hidden: boolean) => {}),
    screen: { orientation: 1, isWindowSideways: false, listeners: new Set<Listener>() },
}));
vi.mock("expo-screen-orientation", () => ({
    // Its iOS module refuses PORTRAIT (2) on an iPhone without a Home button.
    OrientationLock: { DEFAULT: 0, PORTRAIT: 2, PORTRAIT_UP: 3, LANDSCAPE: 5 },
    Orientation: { UNKNOWN: 0, PORTRAIT_UP: 1, PORTRAIT_DOWN: 2, LANDSCAPE_LEFT: 3, LANDSCAPE_RIGHT: 4 },
    lockAsync,
    getOrientationAsync: async () => screen.orientation,
    addOrientationChangeListener: (listener: Listener) => {
        screen.listeners.add(listener);
        return { remove: () => screen.listeners.delete(listener) };
    },
}));
vi.mock("react-native", () => ({
    Dimensions: {
        get: () => (screen.isWindowSideways ? { width: 874, height: 402 } : { width: 402, height: 874 }),
    },
}));
vi.mock("expo-status-bar", () => ({ StatusBar: { setHidden } }));

let device: typeof import("./readerScreenDevice").readerScreenDevice;

/** Asks for the orientation, and lets everything run that waits for no turn of the screen. */
async function request(orientation: Orientation): Promise<void> {
    device.requestOrientation(orientation);
    await vi.advanceTimersByTimeAsync(0);
}

/** The screen has turned, and Expo says so, though not always which way. */
async function turned(orientation: number, expoSays = orientation): Promise<void> {
    screen.isWindowSideways = orientation === SIDEWAYS;
    await expoReports(expoSays);
}

async function expoReports(orientation: number): Promise<void> {
    screen.orientation = orientation;
    [...screen.listeners].forEach((listener) => listener());
    await vi.advanceTimersByTimeAsync(0);
}

/** Long enough for iOS to have taken in the request for the upright screen. */
const requestTaken = () => vi.advanceTimersByTimeAsync(500);

const locks = () => lockAsync.mock.calls.map(([lock]) => lock);

beforeEach(async () => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    screen.orientation = UPRIGHT;
    screen.isWindowSideways = false;
    screen.listeners.clear();
    vi.resetModules();
    device = (await import("./readerScreenDevice")).readerScreenDevice;
});

afterEach(() => {
    vi.useRealTimers();
});

test.each(["any", "portrait", "landscape"] as const)("on iOS the orientation %s is one lock of Expo's", async (orientation) => {
    await request(orientation);
    expect(locks()).toEqual([LOCK[orientation]]);
});

test("after a landscape book the screen turns upright, and iOS hears that it is to stay so, before it follows the device again", async () => {
    await request("landscape");
    await turned(SIDEWAYS);
    await request("any");
    expect(locks()).toEqual([LOCK.landscape, LOCK.portrait]);
    await turned(UPRIGHT);
    expect(locks()).toEqual([LOCK.landscape, LOCK.portrait, LOCK.portrait]);
    await requestTaken();
    expect(locks()).toEqual([LOCK.landscape, LOCK.portrait, LOCK.portrait, LOCK.any]);
    expect(screen.listeners.size).toBe(0);
});

test("the screen turns upright also when Expo says that it did before it has", async () => {
    await request("landscape");
    await turned(SIDEWAYS, UNKNOWN);
    await request("any");
    await expoReports(UPRIGHT);
    expect(locks()).toEqual([LOCK.landscape, LOCK.portrait]);
    await turned(UPRIGHT);
    await requestTaken();
    expect(locks()).toEqual([LOCK.landscape, LOCK.portrait, LOCK.portrait, LOCK.any]);
});

test("the screen follows the device again also when iOS refuses to turn it upright", async () => {
    await request("landscape");
    await turned(SIDEWAYS);
    await request("any");
    await vi.advanceTimersByTimeAsync(2000);
    await requestTaken();
    expect(locks()).toEqual([LOCK.landscape, LOCK.portrait, LOCK.portrait, LOCK.any]);
});

test.each([
    ["knows it", SIDEWAYS],
    ["does not know it", UNKNOWN],
])("a screen that was sideways before the landscape book stays so after it, when Expo %s", async (_when, expoSays) => {
    await turned(SIDEWAYS, expoSays);
    await request("landscape");
    await request("any");
    expect(locks()).toEqual([LOCK.landscape, LOCK.any]);
});

test("a book that opens while the screen still turns back has the say", async () => {
    await request("landscape");
    await turned(SIDEWAYS);
    await request("any");
    await request("portrait");
    await turned(UPRIGHT);
    expect(locks()).toEqual([LOCK.landscape, LOCK.portrait, LOCK.portrait]);
});

test("a book that opens while iOS takes in the request for the upright screen has the say", async () => {
    await request("landscape");
    await turned(SIDEWAYS);
    await request("any");
    await turned(UPRIGHT);
    await request("landscape");
    await requestTaken();
    expect(locks()).toEqual([LOCK.landscape, LOCK.portrait, LOCK.portrait, LOCK.landscape]);
});

test("a landscape book that closes while the screen still turns to it leaves the screen upright", async () => {
    await request("landscape");
    await request("any");
    await turned(SIDEWAYS);
    await vi.advanceTimersByTimeAsync(600);
    expect(locks()).toEqual([LOCK.landscape, LOCK.portrait]);
    await turned(UPRIGHT);
    await requestTaken();
    expect(locks()).toEqual([LOCK.landscape, LOCK.portrait, LOCK.portrait, LOCK.any]);
});

test("a book that may rotate, opened just after the screen turned back upright, soon follows the device", async () => {
    await request("landscape");
    await turned(SIDEWAYS);
    await request("any");
    await turned(UPRIGHT);
    lockAsync.mockClear();
    await request("any");
    await requestTaken();
    expect(locks()).toEqual([LOCK.portrait, LOCK.any]);
});

test("a second landscape book that opens while the screen still turns back also leaves it upright", async () => {
    await request("landscape");
    await turned(SIDEWAYS);
    await request("any");
    await request("landscape");
    await request("any");
    await turned(UPRIGHT);
    await requestTaken();
    expect(locks()).toEqual([
        LOCK.landscape,
        LOCK.portrait,
        LOCK.landscape,
        LOCK.portrait,
        LOCK.portrait,
        LOCK.any,
    ]);
});

test("a landscape book that closes at once does not turn the screen", async () => {
    device.requestOrientation("landscape");
    await request("any");
    expect(locks()).toEqual([LOCK.any]);
});

test.each([true, false])("on iOS the status bar shows %s, whatever the navigation bar", (statusBar) => {
    device.setSystemBars({ statusBar, navigationBar: true });
    expect(setHidden).toHaveBeenCalledExactlyOnceWith(!statusBar);
});
