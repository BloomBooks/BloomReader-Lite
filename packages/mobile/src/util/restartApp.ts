import { BackHandler } from "react-native";
import { bloomReaderAndroid } from "./bloomReaderAndroid";

/** Starts the app again in a new process. Where that cannot be done, the app ends, and the user starts it again. */
export function restartApp(): void {
    try {
        if (bloomReaderAndroid) return bloomReaderAndroid.restartApp();
    } catch (e) {
        console.warn("Could not restart the app.", e);
    }
    BackHandler.exitApp();
}
