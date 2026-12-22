import { appFeatureSchema, type MethodResult } from "bloom-reader-shared/dist/bridge/contract";

/**
 * What the Android app's backend answers to `getAppVersion` in a beta or release build: every feature of the drawer but
 * "Check Location Analytics", and its store page.
 */
export function androidAppVersion(version: string): MethodResult<"getAppVersion"> {
    return {
        version,
        features: appFeatureSchema.options.filter((feature) => feature !== "checkLocationAnalytics"),
        storeUrl: "https://play.google.com/store/apps/details?id=org.sil.bloom.reader",
    };
}
