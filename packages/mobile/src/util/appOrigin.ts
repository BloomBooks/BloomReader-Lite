import { ANDROID_APP_ORIGIN, ANDROID_BOOK_ORIGIN } from "@shared/bridge/webView";
import { requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";
import { Locations } from "../constants/Locations";

/**
 * SPIKE (BL-17544): on Android the app's pages, the open book and the thumbnails come from an app origin that the
 * AppOrigin module (modules/app-origin) serves, and the WebView gets no file access. Elsewhere (iOS) they are still
 * file:// URLs.
 */
const appOriginModule = Platform.OS === "android" ? requireNativeModule("AppOrigin") : undefined;

export const APP_ORIGIN: string | undefined = appOriginModule?.install() as string | undefined;

/** Whether the AppOrigin module serves the web bundle and Bloom Player from the APK, so they need no copy. */
export const WEB_BUNDLE_IN_APP: boolean = !!appOriginModule?.hasBundledWeb();

if (APP_ORIGIN !== undefined && APP_ORIGIN !== ANDROID_APP_ORIGIN) {
    throw new Error(`The AppOrigin module serves ${APP_ORIGIN}, not ${ANDROID_APP_ORIGIN}.`);
}

/** The folder URL of the book list and Bloom Player. */
export const WEB_ROOT_URL = APP_ORIGIN ? `${APP_ORIGIN}/www` : Locations.WebRootFolder;

/** The URL of a file in the open book's folder. */
export function openBookFileUrl(unzippedBookFolder: string, fileName: string): string {
    return APP_ORIGIN
        ? `${ANDROID_BOOK_ORIGIN}/${encodeURIComponent(fileName)}`
        : `${unzippedBookFolder}/${encodeURIComponent(fileName)}`;
}

/** The URL of a stored thumbnail, or undefined where it must go as a data: URL. */
export function thumbnailOriginUrl(thumbPath: string): string | undefined {
    if (!APP_ORIGIN) return undefined;
    const name = thumbPath.slice(thumbPath.lastIndexOf("/") + 1);
    // The file name is already percent-encoded where it came from a file:// URL; decode first so it is not doubled.
    return `${APP_ORIGIN}/thumbs/${encodeURIComponent(decodeURIComponent(name))}`;
}
