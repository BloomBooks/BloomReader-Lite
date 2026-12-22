import { beforeEach, expect, test, vi } from "vite-plus/test";

const { watchPositionAsync, hasServicesEnabledAsync, requestMultiple } = vi.hoisted(() => ({
    requestMultiple: vi.fn(async (_permissions: string[]) => ({})),
    watchPositionAsync: vi.fn(async (_options: object, _callback: () => void) => ({ remove: () => {} })),
    hasServicesEnabledAsync: vi.fn(async () => true),
}));
vi.mock("expo-location", () => ({ Accuracy: { High: 4 }, watchPositionAsync, hasServicesEnabledAsync }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));
vi.mock("react-native", () => ({
    Alert: {},
    Linking: {},
    PermissionsAndroid: {
        PERMISSIONS: {
            ACCESS_FINE_LOCATION: "android.permission.ACCESS_FINE_LOCATION",
            ACCESS_COARSE_LOCATION: "android.permission.ACCESS_COARSE_LOCATION",
        },
        requestMultiple,
    },
}));
vi.mock("../l10n/nativeIntl", () => ({ nativeIntl: () => ({ formatMessage: () => "" }) }));
vi.mock("../util/bloomReaderAndroid", () => ({ bloomReaderAndroid: null }));
vi.mock("./analytics", () => ({ track: () => {} }));

const { locationDevice } = await import("./locationDevice.android");

beforeEach(() => {
    watchPositionAsync.mockClear();
});

test("keeping the location current asks for a location every hour, without a dialog about accuracy, once a run", async () => {
    const device = locationDevice();
    device.keepLocationCurrent();
    device.keepLocationCurrent();
    expect(watchPositionAsync).toHaveBeenCalledOnce();
    expect(watchPositionAsync.mock.calls[0][0]).toEqual({
        accuracy: 4,
        timeInterval: 3_600_000,
        distanceInterval: 0,
        mayShowUserSettingsDialog: false,
    });
});

test("a request that fails is made again the next time", async () => {
    watchPositionAsync.mockRejectedValueOnce(new Error("No permission"));
    const device = locationDevice();
    device.keepLocationCurrent();
    await vi.waitFor(() => expect(watchPositionAsync).toHaveBeenCalledOnce());
    await new Promise((resolve) => setTimeout(resolve, 0));
    device.keepLocationCurrent();
    expect(watchPositionAsync).toHaveBeenCalledTimes(2);
});

test("the request asks for the fine and the coarse location together, which Android 12 and later require", async () => {
    await locationDevice().requestPermission();
    expect(requestMultiple).toHaveBeenCalledWith([
        "android.permission.ACCESS_FINE_LOCATION",
        "android.permission.ACCESS_COARSE_LOCATION",
    ]);
});

test("whether the location service is on is expo-location's answer", async () => {
    hasServicesEnabledAsync.mockResolvedValueOnce(false);
    await expect(locationDevice().isLocationEnabled()).resolves.toBe(false);
});
