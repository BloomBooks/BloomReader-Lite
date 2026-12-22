import type { LocationDevice } from "./location";

/**
 * The location analytics' device, which only Android has (locationDevice.android.ts): the app sends analytics with a
 * location on Android only, and keeps expo-location out of the iOS app.
 */
export function locationDevice(): LocationDevice {
    throw new Error("The app reads the location on Android only.");
}
