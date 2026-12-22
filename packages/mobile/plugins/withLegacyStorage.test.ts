import { expect, test } from "vite-plus/test";
import type { AndroidConfig } from "expo/config-plugins";
import withLegacyStorage from "./withLegacyStorage.js";

const { useLegacyStorage } = withLegacyStorage;

// The parts of AndroidManifest.xml that the plugin changes.
const manifest = (): AndroidConfig.Manifest.AndroidManifest => ({
    manifest: {
        $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
        "uses-permission": [
            { $: { "android:name": "android.permission.INTERNET" } },
            { $: { "android:name": "android.permission.READ_EXTERNAL_STORAGE" } },
            { $: { "android:name": "android.permission.WRITE_EXTERNAL_STORAGE" } },
        ],
        application: [{ $: { "android:name": ".MainApplication" } }],
    },
} as AndroidConfig.Manifest.AndroidManifest);

test("the storage permissions are declared once each, up to Android 11 over any library's limit, and the other permissions stay", () => {
    const permissions = useLegacyStorage(useLegacyStorage(manifest())).manifest["uses-permission"];
    expect(permissions).toEqual([
        { $: { "android:name": "android.permission.INTERNET" } },
        {
            $: {
                "android:name": "android.permission.READ_EXTERNAL_STORAGE",
                "android:maxSdkVersion": "30",
                "tools:replace": "android:maxSdkVersion",
            },
        },
        {
            $: {
                "android:name": "android.permission.WRITE_EXTERNAL_STORAGE",
                "android:maxSdkVersion": "30",
                "tools:replace": "android:maxSdkVersion",
            },
        },
    ]);
});

test("the app asks for the storage it had before scoped storage, and keeps it on a phone upgraded to Android 11", () => {
    const application = useLegacyStorage(manifest()).manifest.application![0].$;
    expect(application).toMatchObject({
        "android:requestLegacyExternalStorage": "true",
        "android:preserveLegacyExternalStorage": "true",
    });
});

test("the manifest declares the tools namespace that the permissions' tools:replace needs", () => {
    expect(useLegacyStorage(manifest()).manifest.$).toEqual({
        "xmlns:android": "http://schemas.android.com/apk/res/android",
        "xmlns:tools": "http://schemas.android.com/tools",
    });
});
