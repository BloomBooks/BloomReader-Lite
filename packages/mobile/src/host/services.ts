import AsyncStorage from "@react-native-async-storage/async-storage";
import { createArrivals } from "@shared/books/arrivals";
import { sendEvent } from "@shared/bridge/server";
import { createPageDataStore } from "@shared/reader/pageData";
import { createConsoleErrorReporter } from "../reader/consoleErrors";
import { createWebViewHostTransport } from "../api/webViewHostTransport";
import { Locations } from "../constants/Locations";
import { createDownloadService } from "../storage/downloads";
import { createLostBooksFinder, lostBooksDevice } from "../storage/lostBooks";
import { createFileOpener } from "../storage/openFiles";
import { createWifiReceiver, wifiDevice } from "../storage/wifiReceive";
import { writeToErrorLog } from "../util/ErrorLog";

/**
 * The native host's services, one of each for the app's life, as `sharing` is. Each is made by a `create…(device)`
 * factory, so that a desktop or browser backend can make the same service with a device of its own. None needs React;
 * WebviewHost, which does, uses `watchDownloading`.
 */

/** Carries the bridge's messages to and from the book list's page. WebviewHost gives it the WebView. */
export const transport = createWebViewHostTransport();

const downloadWatchers = new Set<(downloading: boolean) => void>();

/** Calls `watcher` with whether any download runs, each time the downloads change. Returns a function that stops it. */
export function watchDownloading(watcher: (downloading: boolean) => void): () => void {
    downloadWatchers.add(watcher);
    return () => downloadWatchers.delete(watcher);
}

/** The downloads from Bloom Library. */
export const downloads = createDownloadService((params) => {
    sendEvent(transport, "downloadsChanged", params);
    const downloading = params.downloads.titles.length > 0;
    downloadWatchers.forEach((watcher) => watcher(downloading));
});

/** Adds the files that other apps send and that the user picks. */
export const fileOpener = createFileOpener();

/** Receives books from Bloom Editor over WiFi. */
export const wifiReceiver = createWifiReceiver(wifiDevice(fileOpener.importFile), (progress) =>
    sendEvent(transport, "wifiProgress", progress)
);

/** Finds the books in the existing Bloom Reader's `Bloom` folder and in a folder that the user picks. */
export const lostBooks = createLostBooksFinder(lostBooksDevice(fileOpener.importFile));

/** The files that arrived without the book list asking, until it takes them. */
export const arrivals = createArrivals(() => sendEvent(transport, "arrivalsWaiting", {}));

/** What the activities in each book keep for their pages, such as a quiz's answers. */
export const pageData = createPageDataStore(AsyncStorage, Locations.BooksFolder);

/** Logs the console errors of the book's frames, and has the book list show those of its activities. */
export const consoleErrors = createConsoleErrorReporter({
    log: writeToErrorLog,
    activityError: (params) => sendEvent(transport, "activityError", params),
});

/**
 * Whether a book is open in Bloom Player's frame, from openBook until bookClosed. WebviewHost opens a link that leaves
 * the page in the device's browser while one is.
 */
export const reader = { open: false };
