import { ANDROID_STORE_URL, type AppFeature, appFeatureSchema } from "@shared/bridge/contract";

/**
 * The features of the navigation drawer that this backend has on the platform `os` (React Native's `Platform.OS`), and
 * the store page that "Share Bloom Reader app" sends. Android has them all, as the existing Bloom Reader does: each
 * needs an Android module (WiFi transfer, the `Bloom` folder, the APK) or, for the reading stats, the analytics that
 * only Android sends. Other platforms have none of them yet.
 */
export function appCapabilities(os: string): { features: AppFeature[]; storeUrl?: string } {
    if (os !== "android") return { features: [] };
    return {
        features: [...appFeatureSchema.options],
        storeUrl: ANDROID_STORE_URL,
    };
}
