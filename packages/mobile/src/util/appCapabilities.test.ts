import { appFeatureSchema } from "@shared/bridge/contract";
import { expect, test } from "vite-plus/test";
import { ANDROID_STORE_URL, appCapabilities } from "./appCapabilities";

test("Android has every feature of the drawer, as the existing Bloom Reader, and its store page", () => {
    const { features, storeUrl } = appCapabilities("android");
    expect([...features].sort()).toEqual([...appFeatureSchema.options].sort());
    expect(storeUrl).toBe(ANDROID_STORE_URL);
});

test("iOS has none of them yet, and no store page to send", () => {
    expect(appCapabilities("ios")).toEqual({ features: [] });
});
