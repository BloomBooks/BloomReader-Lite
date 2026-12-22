import AsyncStorage from "@react-native-async-storage/async-storage";
import { createArrivals } from "bloom-reader-shared/books/arrivals";
import { sendEvent } from "bloom-reader-shared/bridge/server";
import { frontendCollection } from "../api/bookIds";
import { subscribeToCollectionChanges } from "../models/BookCollection";
import { createConsoleErrorReporter } from "../reader/consoleErrors";
import { createWebViewHostTransport } from "../api/webViewHostTransport";
import { createReaderScreen } from "../reader/readerScreen";
import { createBookReopener } from "../reader/reopenBook";
import { File } from "expo-file-system";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import { createDownloadService } from "../storage/downloads";
import { createBloomFolder } from "../storage/bloomFolder";
import { bloomFolderDevice } from "../storage/bloomFolderDevice";
import { createLostBooksFinder, lostBooksDevice } from "../storage/lostBooks";
import { createFileOpener } from "../storage/openFiles";
import { createWifiReceiver, wifiDevice } from "../storage/wifiReceive";
import { writeToErrorLog } from "../util/ErrorLog";

/**
 * The native host's services, one of each for the app's life, as `sharing` is. Each is made by a `create…(device)`
 * factory, so that a desktop or browser backend can make the same service with a device of its own. None needs React.
 */

/** Carries the bridge's messages to and from the book list's page. WebviewHost gives it the WebView. */
export const transport = createWebViewHostTransport();

// The book list follows every change to the collection, so no code that changes it needs to tell the list.
subscribeToCollectionChanges((collection) =>
    sendEvent(transport, "collectionChanged", frontendCollection(collection))
);

/** The downloads from Bloom Library. */
export const downloads = createDownloadService({
    changed: (params) => sendEvent(transport, "downloadsChanged", params),
    ended: () => sendEvent(transport, "downloadsEnded", {}),
});

/** Adds the files that other apps send and that the user picks. */
export const fileOpener = createFileOpener();

/** Receives books from Bloom Editor over WiFi. */
export const wifiReceiver = createWifiReceiver(wifiDevice(fileOpener.importFile), (progress) =>
    sendEvent(transport, "wifiProgress", progress)
);

/** The `Bloom` folder at the root of the phone's shared storage, and how the app may read it. */
export const bloomFolder = createBloomFolder(bloomFolderDevice);

/** Finds the books in the existing Bloom Reader's `Bloom` folder and in a folder that the user picks. */
export const lostBooks = createLostBooksFinder(lostBooksDevice(bloomFolder, fileOpener.importFile));

/** The files that arrived without the book list asking, until it takes them. */
export const arrivals = createArrivals(() => sendEvent(transport, "arrivalsWaiting", {}));

/** Shows a short message in the book list, where the existing Bloom Reader shows a toast. */
export const showMessage = (text: string) => sendEvent(transport, "showMessage", { text });

/** Logs the console errors of the book's frames, and shows a message for those of its activities. */
export const consoleErrors = createConsoleErrorReporter({ log: writeToErrorLog, showMessage });

/**
 * Whether a book is open in Bloom Player's frame, from openBook until bookClosed. WebviewHost opens a link that leaves
 * the page in the device's browser while one is.
 */
export const reader = { open: false };

/** Whether Android made the app's activity again from the state that it saved, rather than starting it afresh. */
export const activityRecreated = () => bloomReaderAndroid?.activityRecreated() ?? false;

/** The files that other apps have sent since the last call, on Android (see sentFiles.ts). */
export const takeSentUrls = () => bloomReaderAndroid?.takeSentUrls();

/** Brings back the book that was open when Android ended the app's process, or the WebView's page process. */
export const bookReopener = createBookReopener({
    storage: AsyncStorage,
    activityRecreated,
    exists: (path) => new File(path).exists,
});

/** How the screen behaves while a book is open: its orientation and system bars. */
export const readerScreen = createReaderScreen();
