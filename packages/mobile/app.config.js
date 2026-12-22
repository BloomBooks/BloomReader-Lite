/**
 * Like app.json, but allows dynamic configuration
 * Documentation: https://docs.expo.dev/versions/latest/config/app/
 */

import { readFileSync } from "node:fs";

const releaseChannel = process.env.RELEASE_CHANNEL?.toLowerCase();

// The languages that the web UI ships, from packages/web/src/l10n/languages.json.
const uiLanguages = JSON.parse(readFileSync(new URL("../web/src/l10n/languages.json", import.meta.url), "utf8"));

// The app's name until it is ready to replace the existing Bloom Reader (see "Release" in PLAN.md), and after.
const PREVIEW_APP_NAME = "BR Preview";
const RELEASE_APP_NAME = "Bloom Reader";
const baseAppName = PREVIEW_APP_NAME;

export default {
    name: baseAppName + getAppNameSuffix(),
    // The app's name in the languages that translate it (see getAppNameLocales).
    locales: getAppNameLocales(baseAppName, getAppNameSuffix()),
    // The slug names the team's Expo project, so it keeps the app's old name.
    slug: "bloom-reader-lite-mobile", // Used in Expo URLs or the project name in Expo Go, I think. I don't think it needs to vary based on release channel.
    version: "0.1.0",
    platforms: ["android", "ios"], // packages/web is a separate app, not Expo's web build of this one
    owner: "bloombooks",
    // As in the existing Bloom Reader, the screen follows the device on Android, and the reader locks it for a book that
    // cannot rotate (src/reader/readerScreen.ts). iOS has no such lock yet, so it stays portrait (see infoPlist below).
    orientation: "default",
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
            // What Expo writes for orientation "portrait". Setting it here makes Expo leave it as it is.
            UISupportedInterfaceOrientations: ["UIInterfaceOrientationPortrait", "UIInterfaceOrientationPortraitUpsideDown"],
        },
    },
    android: {
        package: getPackageIdentifier(),
        intentFilters: getSentFileIntentFilters(),
        // react-native-blob-util asks for this for its downloads without a notification. The app's downloads show the
        // DownloadManager's notification, as the existing Bloom Reader's do, so the app does not need it.
        blockedPermissions: ["android.permission.DOWNLOAD_WITHOUT_NOTIFICATION"],

        // ENHANCE: Create the adaptive icon. See instructions here: https://docs.expo.dev/develop/user-interface/app-icons/#android. It's not hard.
        // "adaptiveIcon": {
        //     "foregroundImage": "./assets/adaptive-icon.png",
        //     "backgroundColor": "#ffffff"
        // }
    },
    extra: {
        // Chooses where analytics events go (see src/analytics/segment.ts).
        releaseChannel,
        eas: {
            projectId: "1fb41809-af21-48d4-9a9b-f39d83c209f1",
        },
    },
    plugins: [
        "expo-updates",
        "./plugins/withShortObjectPaths",
        // Adds the AppDelegate method with which iOS hands the app a download that ended while it was not running.
        "react-native-blob-util",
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

// What follows the app's name in a build that installs beside the store's (see getPackageIdentifier).
// expo prebuild names the Xcode project after the app, without spaces; APP_NAME in .github/workflows/ios-simulator.yml
// must match it.
function getAppNameSuffix() {
    switch (releaseChannel) {
        case "developer":
            return " (Dev)";
        case "beta-internal":
            return " (Beta)";
        case "release-internal":
            return " (Release)";
        case "alpha":
        case "beta":
        case "release":
        case undefined:
            return "";
        default:
            console.warn("Unknown releaseChannel " + releaseChannel);
            return "";
    }
}

/**
 * The app's name, as Android shows it under the app's icon, in each language whose translation of the existing Bloom
 * Reader's `app_name` differs from "Bloom Reader", keyed by the language tags that Android matches the device's
 * language with: the shipped languages and their aliases, as the web UI matches them. Each is the existing Bloom
 * Reader's translation, from its strings in packages/web/src/l10n/existing-bloom-reader, followed by `suffix`.
 *
 * Those translations are of "Bloom Reader", so they apply only once the app is called that. Until then the app is
 * "BR Preview" in every language, so that it can be told apart from the existing Bloom Reader on a phone that has both,
 * and this gives undefined. Android only: iOS would need `CFBundleDisplayName` as well.
 */
export function getAppNameLocales(appName, suffix) {
    if (appName !== RELEASE_APP_NAME) return undefined;
    const translatedName = (tag) => {
        const strings = readFileSync(
            new URL(`../web/src/l10n/existing-bloom-reader/${tag}.xml`, import.meta.url),
            "utf8",
        );
        return strings.match(/<string name="app_name">([^<]*)<\/string>/)?.[1].trim();
    };
    const tags = [
        ...uiLanguages.languages.map(({ tag }) => [tag, tag]),
        // "in" is Android's old code for Indonesian, which Expo writes for "id" by itself.
        ...Object.entries(uiLanguages.aliases).filter(([alias]) => alias !== "in"),
    ];
    const locales = {};
    for (const [androidTag, uiTag] of tags) {
        const name = translatedName(uiTag);
        if (name && name !== RELEASE_APP_NAME) locales[androidTag] = { android: { app_name: name + suffix } };
    }
    return locales;
}

// The shipped languages and their aliases. "in" is Android's old code for Indonesian, which iOS calls "id".
function getIosLocalizations() {
    const aliases = Object.keys(uiLanguages.aliases).filter((alias) => alias !== "in");
    return ["en", ...uiLanguages.languages.map(({ tag }) => tag), ...aliases];
}

// The existing Bloom Reader's filters for the files that other apps send it: a file manager, a chat app, email or
// Bluetooth (its AndroidManifest.xml, lines 71-224). The first two match by the end of the file's path, with and without
// a MIME type, and the third by MIME type alone, for apps that give no name in the path. The existing Bloom Reader has
// no .bloomshelf patterns; this app has, because it adds the shelves that it is sent.
function getSentFileIntentFilters() {
    const endings = ["bloompub", "bloomd", "bloombundle", "bloomshelf"].flatMap((ending) => [ending, `${ending}.enc`]);
    // Android's pattern matcher fails when the path has other periods before the extension, so there is a pattern for
    // each number of them up to five. A backslash is written twice in the manifest, as in the existing Bloom Reader's.
    const pathPatterns = endings.flatMap((ending) =>
        [1, 2, 3, 4, 5, 6].map((periods) => ".*\\\\.".repeat(periods) + ending.replaceAll(".", "\\\\.")),
    );
    const mimeTypes = [
        "application/vnd.bloom",
        "application/bloom",
        "application/vnd.bloompub",
        "application/bloompub",
        "application/vnd.bloomd",
        "application/bloomd",
        "application/vnd.bloombundle",
        "application/bloombundle",
        // Gmail does not put the file's name in the path.
        "application/octet-stream",
        // WhatsApp
        "application/zip",
        // Google Drive
        "application/x-zip",
    ];
    const filter = (data) => ({
        action: "VIEW",
        category: ["BROWSABLE", "DEFAULT"],
        data: [{ scheme: "file" }, { scheme: "content" }, ...data],
    });
    const byPath = [{ host: "*" }, ...pathPatterns.map((pathPattern) => ({ pathPattern }))];
    return [
        filter(byPath),
        filter([...byPath, { mimeType: "*/*" }]),
        filter(mimeTypes.map((mimeType) => ({ mimeType }))),
    ];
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
