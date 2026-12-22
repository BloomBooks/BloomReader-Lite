import { beforeEach, expect, test, vi } from "vite-plus/test";

const { lockAsync, setHidden, setVisibilityAsync } = vi.hoisted(() => ({
    lockAsync: vi.fn(async (_lock: number) => {}),
    setHidden: vi.fn((_hidden: boolean) => {}),
    setVisibilityAsync: vi.fn(async (_visibility: string) => {}),
}));
vi.mock("expo-screen-orientation", () => ({
    // Expo's values, which its Android module maps to SCREEN_ORIENTATION_UNSPECIFIED, _SENSOR_PORTRAIT and _SENSOR_LANDSCAPE.
    OrientationLock: { DEFAULT: 0, PORTRAIT: 2, LANDSCAPE: 5 },
    lockAsync,
}));
vi.mock("expo-status-bar", () => ({ StatusBar: { setHidden } }));
vi.mock("expo-navigation-bar", () => ({ setVisibilityAsync }));

const { readerScreenDevice } = await import("./readerScreenDevice.android");

beforeEach(() => {
    lockAsync.mockClear();
    setHidden.mockClear();
    setVisibilityAsync.mockClear();
});

test.each([
    ["any", 0],
    ["portrait", 2],
    ["landscape", 5],
] as const)("the orientation %s is Expo's lock %s", (orientation, lock) => {
    readerScreenDevice.requestOrientation(orientation);
    expect(lockAsync).toHaveBeenCalledExactlyOnceWith(lock);
});

test.each([
    [true, true, false, "visible"],
    [false, true, true, "visible"],
    [false, false, true, "hidden"],
])(
    "with the status bar shown %s and the navigation bar shown %s, the status bar is hidden %s and the navigation bar %s",
    (statusBar, navigationBar, statusBarHidden, visibility) => {
        readerScreenDevice.setSystemBars({ statusBar, navigationBar });
        expect(setHidden).toHaveBeenCalledExactlyOnceWith(statusBarHidden);
        expect(setVisibilityAsync).toHaveBeenCalledExactlyOnceWith(visibility);
    }
);
