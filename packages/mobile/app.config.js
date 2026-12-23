/**
 * Like app.json, but allows dynamic configuration
 * Documentation: https://docs.expo.dev/versions/latest/config/app/
 */

import { readFileSync } from "node:fs";

const releaseChannel = process.env.RELEASE_CHANNEL?.toLowerCase();

// The languages that the web UI ships, from packages/web/src/l10n/languages.json.
const uiLanguages = JSON.parse(readFileSync(new URL("../web/src/l10n/languages.json", import.meta.url), "utf8"));

// The app's name until it is ready to replace the existing Bloom Reader as "Bloom Reader" (see "Release" in PLAN.md).
const baseAppName = "BR Preview";

export default {
    name: baseAppName + getAppNameSuffix(),
    // The slug names the team's Expo project, so it keeps the app's old name.
    slug: "bloom-reader-lite-mobile", // Used in Expo URLs or the project name in Expo Go, I think. I don't think it needs to vary based on release channel.
    version: "0.1.0",
    platforms: ["android", "ios"], // packages/web is a separate app, not Expo's web build of this one
    owner: "bloombooks",
    // As in the existing Bloom Reader, the screen follows the device, and the reader locks it for a book that cannot
    // rotate (src/reader/readerScreen.ts).
    orientation: "default",
    icon: "./assets/BloomIcon.png",
    // On Android this takes effect only through the package expo-system-ui, whose config plugin writes it into the
    // native project and whose native code applies it as the app starts. No code imports that package, so it looks
    // unused in package.json; without it the app would follow the device's dark mode.
    userInterfaceStyle: "light",
    assetBundlePatterns: ["**/*"],
    ios: {
        supportsTablet: true,
        bundleIdentifier: getPackageIdentifier(),
        buildNumber: "1", // typically a single integer (but as a string)
        // Apple refuses an icon with transparent parts, and iOS cuts off the corners, so this one is on white with a margin.
        icon: "./assets/AppIcon-ios.png",
        // The app encrypts nothing itself: it uses only the system's HTTPS, which Apple's export rules exempt.
        config: { usesNonExemptEncryption: false },
        privacyManifests: getPrivacyManifest(),
        infoPlist: {
            ...getSentFileTypes(),
            // Apple refuses a build whose code can reach the photo library without these. react-native-blob-util can,
            // but the app never asks it to, so iOS never shows them.
            NSPhotoLibraryUsageDescription: "Bloom Reader does not use your photos.",
            NSPhotoLibraryAddUsageDescription: "Bloom Reader does not add to your photos.",
            // Without these, WKWebView reports "en" as navigator.language whatever the device's language, so the web UI,
            // bloom-player and Bloom Library would all show English.
            CFBundleLocalizations: getIosLocalizations(),
        },
    },
    android: {
        package: getPackageIdentifier(),
        intentFilters: getSentFileIntentFilters(),
        // react-native-blob-util asks for this for its downloads without a notification. The app's downloads show the
        // DownloadManager's notification, as the existing Bloom Reader's do, so the app does not need it.
        // Expo's template asks for SYSTEM_ALERT_WINDOW in every build, but only React Native's developer tools use it. The
        // debug build's own manifest still asks for it.
        blockedPermissions: [
            "android.permission.DOWNLOAD_WITHOUT_NOTIFICATION",
            "android.permission.SYSTEM_ALERT_WINDOW",
        ],

        // ENHANCE: Create the adaptive icon. See instructions here: https://docs.expo.dev/develop/user-interface/app-icons/#android. It's not hard.
        // "adaptiveIcon": {
        //     "foregroundImage": "./assets/adaptive-icon.png",
        //     "backgroundColor": "#ffffff"
        // }
    },
    extra: {
        // Chooses, with the app's id, where analytics events go (see writeKeyFor in src/analytics/segment.ts).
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
        "./plugins/withActivityStart",
        "./plugins/withLegacyStorage",
        // Dark navigation buttons, because the app is white behind them.
        ["expo-navigation-bar", { style: "dark" }],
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
        // expo-updates stays enabled even without updates over the air, because release builds get their embedded
        // assets through it; the other way of getting them is the one that docs/testing-on-real-phones.md warns of.
        url: "https://u.expo.dev/1fb41809-af21-48d4-9a9b-f39d83c209f1",
        // The app does not ask Expo's update server for an update as it starts: whether to ship updates over the air is
        // not decided (see docs/decisions.md).
        checkAutomatically: "NEVER",
    },
    // A build's runtime version is a hash of everything that makes its native code (see fingerprint.config.js), so an
    // update over the air can reach only the builds whose native code is that of the code it was made from. The hash
    // takes in what this file exports, apart from the version and the build number, so each release channel has
    // runtime versions of its own.
    runtimeVersion: {
        policy: "fingerprint",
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

// The kinds of file that iOS offers this app for, in the Files app, the share sheet and AirDrop: those of
// getSentFileIntentFilters that have a file type of their own. iOS knows a file by the last ending of its name, so it
// cannot offer the app for `.bloompub.enc`, and claiming zip files would offer the app for every zip file.
function getSentFileTypes() {
    const types = [
        { ending: "bloompub", name: "Bloom book" },
        { ending: "bloomd", name: "Bloom book" },
        { ending: "bloomshelf", name: "Bloom bookshelf" },
        { ending: "bloombundle", name: "Bloom books" },
    ].map((type) => ({ ...type, id: `org.sil.bloom.${type.ending}` }));
    return {
        UTExportedTypeDeclarations: types.map(({ ending, name, id }) => ({
            UTTypeIdentifier: id,
            UTTypeDescription: name,
            // AirDrop hands an app only files that are content as well as data.
            UTTypeConformsTo: ["public.data", "public.content"],
            UTTypeTagSpecification: {
                "public.filename-extension": [ending],
                "public.mime-type": [`application/vnd.${ending}`, `application/${ending}`],
            },
        })),
        CFBundleDocumentTypes: types.map(({ name, id }) => ({
            CFBundleTypeName: name,
            CFBundleTypeRole: "Viewer",
            LSHandlerRank: "Owner",
            LSItemContentTypes: [id],
        })),
        // iOS then gives the app a copy of the file, in Documents/Inbox, which it may read.
        LSSupportsOpeningDocumentsInPlace: false,
    };
}

// Apple's privacy manifest: the app collects and tracks nothing on iOS, and why it, with the packages in it, uses each
// of the system's functions that Apple asks to have explained
// (https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api). When iOS sends
// analytics, NSPrivacyCollectedDataTypes must say what.
function getPrivacyManifest() {
    const reasons = {
        // The times of the app's own files, and of files that the user picks.
        FileTimestamp: ["C617.1", "3B52.1"],
        // The app's own settings.
        UserDefaults: ["CA92.1"],
        // Whether there is room for a file, and telling the user when there is not.
        DiskSpace: ["E174.1", "85F4.1"],
        // Measuring time between events in the app.
        SystemBootTime: ["35F9.1"],
    };
    return {
        NSPrivacyTracking: false,
        NSPrivacyTrackingDomains: [],
        NSPrivacyCollectedDataTypes: [],
        NSPrivacyAccessedAPITypes: Object.entries(reasons).map(([category, codes]) => ({
            NSPrivacyAccessedAPIType: `NSPrivacyAccessedAPICategory${category}`,
            NSPrivacyAccessedAPITypeReasons: codes,
        })),
    };
}

// Returns the "bundleIdentifier" (iOS) or "package" identifier (Android).
// The scripts in e2e use the identifier of an alpha build.
function getPackageIdentifier() {
    // The Android app Bloom Reader is "org.sil.bloom.reader". Keep ".preview" until this app is ready to replace it,
    // so that nothing here can touch the real one. Without ".preview", release and beta builds send their analytics to
    // the existing Bloom Reader's sources, and release builds delete the books that they add from the phone's `Bloom`
    // folder (see publishedChannel in src/util/appIdentity.ts).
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
