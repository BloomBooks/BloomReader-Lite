const { withAndroidManifest } = require("expo/config-plugins");

const STORAGE_PERMISSIONS = ["android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE"];

/**
 * Lets the app read the `Bloom` folder directly, as the existing Bloom Reader does (see src/storage/bloomFolder.ts): it
 * declares READ_EXTERNAL_STORAGE and WRITE_EXTERNAL_STORAGE up to Android 11, the last that honours them, in place of
 * any declaration of them in the app, and over expo-file-system's, which go up to Android 12L; it asks Android 10 for the storage that it had before scoped storage
 * (requestLegacyExternalStorage); and it keeps that storage on a phone upgraded to Android 11
 * (preserveLegacyExternalStorage), as the existing Bloom Reader's AndroidManifest.xml does.
 * @param {import("expo/config-plugins").AndroidConfig.Manifest.AndroidManifest} manifest AndroidManifest.xml as Expo's
 * config plugins parse it
 * @returns {import("expo/config-plugins").AndroidConfig.Manifest.AndroidManifest}
 */
function useLegacyStorage(manifest) {
    const root = manifest.manifest;
    root.$ = { ...root.$, "xmlns:tools": "http://schemas.android.com/tools" };
    const others = (root["uses-permission"] ?? []).filter(
        (permission) => !STORAGE_PERMISSIONS.includes(permission.$["android:name"])
    );
    root["uses-permission"] = [
        ...others,
        ...STORAGE_PERMISSIONS.map((name) => ({
            $: { "android:name": name, "android:maxSdkVersion": "30", "tools:replace": "android:maxSdkVersion" },
        })),
    ];
    const application = root.application[0];
    application.$["android:requestLegacyExternalStorage"] = "true";
    application.$["android:preserveLegacyExternalStorage"] = "true";
    return manifest;
}

function withLegacyStorage(config) {
    return withAndroidManifest(config, (config) => {
        config.modResults = useLegacyStorage(config.modResults);
        return config;
    });
}
withLegacyStorage.useLegacyStorage = useLegacyStorage;
module.exports = withLegacyStorage;
