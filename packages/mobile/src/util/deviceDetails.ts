import { Platform } from "react-native";
import { bloomReaderAndroid } from "./bloomReaderAndroid";

/** The phone, as the error-log email and the analytics describe it. */
export interface DeviceDetails {
    /** The operating system's name, such as "Android". */
    osName: string;
    /** The operating system's version, such as "14". */
    osVersion: string;
    manufacturer: string;
    model: string;
}

const OS_NAMES: Partial<Record<typeof Platform.OS, string>> = { android: "Android", ios: "iOS" };

export function deviceDetails(): DeviceDetails {
    const constants = Platform.constants as { Manufacturer?: string; Model?: string; Release?: string };
    return {
        osName: OS_NAMES[Platform.OS] ?? Platform.OS,
        osVersion: constants.Release ?? String(Platform.Version),
        manufacturer: constants.Manufacturer ?? "",
        model: constants.Model ?? "",
    };
}

/** The name that the user gave the device in its settings, as Android stores it; undefined when there is none. */
const givenName = (): string | undefined => bloomReaderAndroid?.deviceName() ?? undefined;

/** The device's name that Bloom Editor shows for a WiFi transfer: the name the user gave it, else its model. */
export const wifiDeviceName = (): string => givenName() ?? deviceDetails().model;

/** The device's name that names a bundle of shared books: the name the user gave it, else its model, else "my". */
export function bundleDeviceName(): string {
    const name = givenName();
    if (name?.trim()) return name;
    const { model } = deviceDetails();
    return model.trim() ? model : "my";
}
