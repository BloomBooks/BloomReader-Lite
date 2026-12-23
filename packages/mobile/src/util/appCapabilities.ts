import { type AppFeature, appFeatureSchema } from "bloom-reader-shared/bridge/contract";

/**
 * The store page that "Share Bloom Reader app" sends as a link. The existing Bloom Reader sends the page of its
 * production app in every flavor, and so does this app.
 */
export const ANDROID_STORE_URL = "https://play.google.com/store/apps/details?id=org.sil.bloom.reader";

/**
 * The features of the navigation drawer that this backend has on the platform `os` (React Native's `Platform.OS`), and
 * the store page that "Share Bloom Reader app" sends. Android has them all, as the existing Bloom Reader does: each
 * needs an Android module (WiFi transfer, the `Bloom` folder, the APK) or, for the reading stats, the analytics that
 * only Android sends. "Check Location Analytics" is there only when `locationCheck` says that the build has it (see
 * showsLocationCheck). Of them all, iOS has only sharing books and emailing the error log yet.
 */
export function appCapabilities(
    os: string,
    locationCheck: boolean
): { features: AppFeature[]; storeUrl?: string } {
    if (os !== "android") return { features: ["shareBooks", "emailErrorLog"] };
    return {
        features: appFeatureSchema.options.filter(
            (feature) => locationCheck || feature !== "checkLocationAnalytics"
        ),
        storeUrl: ANDROID_STORE_URL,
    };
}
