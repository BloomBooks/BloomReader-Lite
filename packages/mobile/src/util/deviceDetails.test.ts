import { describe, expect, test, vi } from "vite-plus/test";

const { platform, native } = vi.hoisted(() => ({
    platform: {
        OS: "android",
        Version: 34 as number | string,
        constants: { Manufacturer: "Google", Model: "Pixel 7", Release: "14" } as Record<string, string | undefined>,
    },
    native: { module: { deviceName: (): string | null => "Kitchen phone" } as { deviceName(): string | null } | null },
}));
vi.mock("react-native", () => ({ Platform: platform }));
vi.mock("./bloomReaderAndroid", () => ({
    get bloomReaderAndroid() {
        return native.module;
    },
}));

const { bundleDeviceName, deviceDetails, wifiDeviceName } = await import("./deviceDetails");

describe("deviceDetails", () => {
    test("on Android it names the system, and gives its version, the phone's make and model, and the user's name for it", () => {
        expect(deviceDetails()).toEqual({
            osName: "Android",
            osVersion: "14",
            manufacturer: "Google",
            model: "Pixel 7",
            name: "Kitchen phone",
        });
    });

    test("on iOS it says iOS and takes the version from Platform.Version, and has no name without the Android module", () => {
        platform.OS = "ios";
        platform.Version = "18.2";
        platform.constants = {};
        native.module = null;
        try {
            expect(deviceDetails()).toEqual({
                osName: "iOS",
                osVersion: "18.2",
                manufacturer: "",
                model: "",
                name: undefined,
            });
        } finally {
            platform.OS = "android";
            platform.Version = 34;
            platform.constants = { Manufacturer: "Google", Model: "Pixel 7", Release: "14" };
            native.module = { deviceName: () => "Kitchen phone" };
        }
    });
});

const details = (name: string | undefined, model: string) => ({
    osName: "Android",
    osVersion: "14",
    manufacturer: "Google",
    model,
    name,
});

test.each([
    ["the user's name", "Kitchen phone", "Pixel 7", "Kitchen phone"],
    ["the model when there is no name", undefined, "Pixel 7", "Pixel 7"],
    ["a blank name as it is", "", "Pixel 7", ""],
])("over WiFi, the device's name is %s", (_case, name, model, expected) => {
    expect(wifiDeviceName(details(name, model))).toBe(expected);
});

test.each([
    ["the user's name", "Kitchen phone", "Pixel 7", "Kitchen phone"],
    ["the model when there is no name", undefined, "Pixel 7", "Pixel 7"],
    ["the model when the name is blank", "  ", "Pixel 7", "Pixel 7"],
    ['"my" when the name and the model are blank', "", " ", "my"],
])("a bundle's device name is %s", (_case, name, model, expected) => {
    expect(bundleDeviceName(details(name, model))).toBe(expected);
});
