/**
 * Like app.json, but allows dynamic configuration
 * Documentation: https://docs.expo.dev/versions/latest/config/app/
 */

import { readFileSync } from "node:fs";

const releaseChannel = process.env.RELEASE_CHANNEL?.toLowerCase();

// The languages that the web UI ships, from packages/web/src/l10n/languages.json.
const uiLanguages = JSON.parse(readFileSync(new URL("../web/src/l10n/languages.json", import.meta.url), "utf8"));

export default {
    name: getAppName(),
    // The slug names the team's Expo project, so it keeps the app's old name.
    slug: "bloom-reader-lite-mobile", // Used in Expo URLs or the project name in Expo Go, I think. I don't think it needs to vary based on release channel.
    version: "0.1.0",
    platforms: ["android", "ios"], // packages/web is a separate app, not Expo's web build of this one
    owner: "bloombooks",
    orientation: "portrait",
    icon: "./assets/BloomIcon.png",
    userInterfaceStyle: "light",
    assetBundlePatterns: ["**/*"],
    ios: {
        supportsTablet: true,
        bundleIdentifier: getPackageIdentifier(),
        buildNumber: "1", // typically a single integer (but as a string)
        infoPlist: {
            // Without these, WKWebView reports "en" as navigator.language whatever the device's language, so the web UI,
            // bloom-player and Bloom Library would all show English.
            CFBundleLocalizations: getIosLocalizations(),
        },
    },
    android: {
        package: getPackageIdentifier(),

        // ENHANCE: Create the adaptive icon. See instructions here: https://docs.expo.dev/develop/user-interface/app-icons/#android. It's not hard.
        // "adaptiveIcon": {
        //     "foregroundImage": "./assets/adaptive-icon.png",
        //     "backgroundColor": "#ffffff"
        // }
    },
    extra: {
        eas: {
            projectId: "1fb41809-af21-48d4-9a9b-f39d83c209f1",
        },
    },
    plugins: [
        "expo-updates",
        "./plugins/withShortObjectPaths",
        [
            "expo-splash-screen",
            {
                image: "./assets/BloomIcon.png",
                resizeMode: "contain",
                backgroundColor: "#ffffff",
            },
        ],
    ],
    updates: {
        // For expo-updates
        url: "https://u.expo.dev/1fb41809-af21-48d4-9a9b-f39d83c209f1",
    },
    runtimeVersion: {
        policy: "appVersion",
    },
};

// expo prebuild names the Xcode project after the app, without spaces; APP_NAME in .github/workflows/ios-simulator.yml
// must match it.
function getAppName() {
    const baseAppName = "BR Preview";
    switch (releaseChannel) {
        case "developer":
            return `${baseAppName} (Dev)`;
        case "beta-internal":
            return `${baseAppName} (Beta)`;
        case "release-internal":
            return `${baseAppName} (Release)`;
        case "alpha":
        case "beta":
        case "release":
        case undefined:
            return baseAppName;
        default:
            console.warn("Unknown releaseChannel " + releaseChannel);
            return baseAppName;
    }
}

// The shipped languages and their aliases, in iOS's codes: zh-Hans for zh-CN. "in" is Android's old code for
// Indonesian, which iOS calls "id".
function getIosLocalizations() {
    const tags = uiLanguages.languages.map(({ tag }) => (tag === "zh-CN" ? "zh-Hans" : tag));
    const aliases = Object.keys(uiLanguages.aliases).filter((alias) => alias !== "in");
    return ["en", ...tags, ...aliases];
}

// Returns the "bundleIdentifier" (iOS) or "package" identifier (Android).
// The scripts in e2e use the identifier of an alpha build.
function getPackageIdentifier() {
    // The Android app Bloom Reader is "org.sil.bloom.reader". Keep ".preview" until this app is ready to replace it,
    // so that nothing here can touch the real one.
    const basePackageIdentifier = "org.sil.bloom.reader.preview";
    switch (releaseChannel) {
        case "developer":
        case "beta-internal":
        case "release-internal":
            // The purpose of this is to allow side-by-side installation on test devices,
            // but when publishing to the app stores (regardless of whether on internal or TestFlight or production),
            // we want it to all have the same package identifier.
            // (Well, at least if you want to use the single-app model that the app stores try to point you to.
            // If you want to have a multi-app model where each track is its own app then obviously they should
            // all have their own package identifier)
            return `${basePackageIdentifier}.${releaseChannel.replaceAll(
                "-",
                "."
            )}`; // FYI, android package identifiers cannot contain "-"
        case "alpha":
        case "beta":
        case "release":
        case undefined:
            return basePackageIdentifier;
        default:
            console.warn("Unknown releaseChannel " + releaseChannel);
            return basePackageIdentifier;
    }
}
