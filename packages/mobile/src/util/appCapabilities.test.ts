import { appFeatureSchema } from "bloom-reader-shared/bridge/contract";
import { expect, test } from "vite-plus/test";
import { ANDROID_STORE_URL, appCapabilities } from "./appCapabilities";

test("Android has every feature of the drawer, as the existing Bloom Reader, and its store page", () => {
    const { features, storeUrl } = appCapabilities("android", true);
    expect([...features].sort()).toEqual([...appFeatureSchema.options].sort());
    expect(storeUrl).toBe(ANDROID_STORE_URL);
});

test("an Android build without the location check has every other feature", () => {
    const { features } = appCapabilities("android", false);
    expect([...features].sort()).toEqual(
        appFeatureSchema.options.filter((feature) => feature !== "checkLocationAnalytics").sort()
    );
});

test("iOS shares books and emails the error log, and has none of the others yet, nor a store page to send", () => {
    expect(appCapabilities("ios", true)).toEqual({ features: ["shareBooks", "emailErrorLog"] });
});
