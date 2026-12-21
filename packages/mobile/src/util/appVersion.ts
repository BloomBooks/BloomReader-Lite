import Constants from "expo-constants";

/** The app's version, the `version` in app.config.js, such as "3.4.0". */
export function appVersion(): string {
    return Constants.expoConfig?.version ?? "";
}
