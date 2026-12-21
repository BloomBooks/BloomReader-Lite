import type { MethodResult } from "bloom-reader-shared/dist/bridge/contract";

/** What the Android app's backend answers to `getAppVersion`: every feature of the drawer, and its store page. */
export function androidAppVersion(version: string): MethodResult<"getAppVersion"> {
    return {
        version,
        features: ["receiveOverWifi", "receiveOverUsb", "shareApp", "findLostBooks", "readingStats"],
        storeUrl: "https://play.google.com/store/apps/details?id=org.sil.bloom.reader",
    };
}
