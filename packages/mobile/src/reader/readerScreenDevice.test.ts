import { beforeEach, expect, test, vi } from "vite-plus/test";

const { lockAsync, setHidden } = vi.hoisted(() => ({
    lockAsync: vi.fn(async (_lock: number) => {}),
    setHidden: vi.fn((_hidden: boolean) => {}),
}));
vi.mock("expo-screen-orientation", () => ({
    // Expo's values. Its iOS module refuses PORTRAIT (2) on an iPhone without a Home button.
    OrientationLock: { DEFAULT: 0, PORTRAIT: 2, PORTRAIT_UP: 3, LANDSCAPE: 5 },
    lockAsync,
}));
vi.mock("expo-status-bar", () => ({ StatusBar: { setHidden } }));

const { readerScreenDevice } = await import("./readerScreenDevice");

beforeEach(() => {
    vi.clearAllMocks();
});

test.each([
    ["any", 0],
    ["portrait", 3],
    ["landscape", 5],
] as const)("on iOS the orientation %s is Expo's lock %s", (orientation, lock) => {
    readerScreenDevice.requestOrientation(orientation);
    expect(lockAsync).toHaveBeenCalledExactlyOnceWith(lock);
});

test.each([true, false])("on iOS the status bar shows %s, whatever the navigation bar", (statusBar) => {
    readerScreenDevice.setSystemBars({ statusBar, navigationBar: true });
    expect(setHidden).toHaveBeenCalledExactlyOnceWith(!statusBar);
});
