import { afterEach, describe, expect, test, vi } from "vite-plus/test";

const androidConstants = { Manufacturer: "Google", Model: "Pixel 7", Release: "14" };
const { platform, native } = vi.hoisted(() => ({
    platform: {
        OS: "android",
        Version: 34 as number | string,
        constants: {} as Record<string, string | undefined>,
    },
    native: { module: null as { deviceName(): string | null } | null },
}));
vi.mock("react-native", () => ({ Platform: platform }));
vi.mock("./bloomReaderAndroid", () => ({
    get bloomReaderAndroid() {
        return native.module;
    },
}));

const { bundleDeviceName, deviceDetails, wifiDeviceName } = await import("./deviceDetails");

/** An Android phone whose model is `model` and whose settings give it the name `name` (null: none). */
function android(name: string | null, model = "Pixel 7") {
    platform.OS = "android";
    platform.Version = 34;
    platform.constants = { ...androidConstants, Model: model };
    native.module = { deviceName: () => name };
}

afterEach(() => android(null));

describe("deviceDetails", () => {
    test("on Android it names the system, and gives its version and the phone's make and model", () => {
        android(null);
        expect(deviceDetails()).toEqual({
            osName: "Android",
            osVersion: "14",
            manufacturer: "Google",
            model: "Pixel 7",
        });
    });

    test("on iOS it says iOS and takes the version from Platform.Version", () => {
        platform.OS = "ios";
        platform.Version = "18.2";
        platform.constants = {};
        native.module = null;
        expect(deviceDetails()).toEqual({ osName: "iOS", osVersion: "18.2", manufacturer: "", model: "" });
    });
});

test.each([
    ["the user's name", "Kitchen phone", "Pixel 7", "Kitchen phone"],
    ["the model when there is no name", null, "Pixel 7", "Pixel 7"],
    ["a blank name as it is", "", "Pixel 7", ""],
])("over WiFi, the device's name is %s", (_case, name, model, expected) => {
    android(name, model);
    expect(wifiDeviceName()).toBe(expected);
});

test.each([
    ["the user's name", "Kitchen phone", "Pixel 7", "Kitchen phone"],
    ["the model when there is no name", null, "Pixel 7", "Pixel 7"],
    ["the model when the name is blank", "  ", "Pixel 7", "Pixel 7"],
    ['"my" when the name and the model are blank', "", " ", "my"],
])("a bundle's device name is %s", (_case, name, model, expected) => {
    android(name, model);
    expect(bundleDeviceName()).toBe(expected);
});

test('without the Android module, a bundle is named "my"', () => {
    platform.OS = "ios";
    platform.constants = {};
    native.module = null;
    expect(bundleDeviceName()).toBe("my");
});
