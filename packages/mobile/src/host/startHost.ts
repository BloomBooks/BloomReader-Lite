import AsyncStorage from "@react-native-async-storage/async-storage";
import { createServer, sendEvent } from "bloom-reader-shared/bridge/server";
import type { BookOrShelf } from "bloom-reader-shared/models/BookOrShelf";
import { Paths } from "expo-file-system";
import * as Linking from "expo-linking";
import { AppState } from "react-native";
import { bridgeEventHandlers, bridgeHandlers, type HostHandlers } from "../api/api";
import { frontendCollection } from "../api/bookIds";
import {
    getCurrentCollection,
    subscribeToCollectionChanges,
    syncCollectionAndFetch,
} from "../models/BookCollection";
import { createUsbArrivalPoll } from "../storage/usbArrivalPoll";
import { onConsoleError } from "../util/appOriginModule";
import { errorWithStack, logError } from "../util/ErrorLog";
import { safeUnlink } from "../util/FileUtil";
import { createSentFiles, isInboxCopy } from "./sentFiles";
import {
    activityRecreated,
    arrivals,
    bookReopener,
    consoleErrors,
    downloads,
    fileOpener,
    lostBooks,
    reader,
    readerScreen,
    takeSentUrls,
    transport,
    wifiReceiver,
} from "./services";

/**
 * Starts everything that the native host does outside React while it shows, and returns a function that stops it.
 * WebviewHost calls it once, as it appears, and gives it the requests that it answers itself (`host`), because they
 * change what it shows.
 */
export function startHost(host: HostHandlers): () => void {
    // The book list follows every change to the collection, so no code that changes it needs to tell the list.
    const stopCollectionChanges = subscribeToCollectionChanges((collection) =>
        sendEvent(transport, "collectionChanged", frontendCollection(collection))
    );

    // The collection catches up with the book files on the device. The book list hears of the result as a change to
    // the collection.
    syncCollectionAndFetch().catch((e) => logError(`Could not read the books folders: ${errorWithStack(e)}`));

    // As in the existing Bloom Reader, the books that arrived in the Bloom folder, such as from Bloom Editor over USB,
    // are added as the app starts and each time it comes back to the front, and the book list highlights the newest.
    // While the app is in front and the book list shows, neither covered by a book nor by Bloom Library, the app also
    // looks every second for a book that Bloom Editor copies there over USB (see importIfUsbArrived).
    const added = (newest: BookOrShelf | undefined) => {
        if (newest) arrivals.bloomFolderBookAdded(newest);
    };
    const importArrived = () =>
        lostBooks
            .importArrived()
            .then(added)
            .catch((e) => console.warn("Could not add the books in the Bloom folder.", e));
    const usbPoll = createUsbArrivalPoll(
        () => lostBooks.importIfUsbArrived().then(added),
        () => !reader.open && !arrivals.holdsBloomFolderBook()
    );
    importArrived();
    if (AppState.currentState === "active") usbPoll.start();

    // As the app starts, it follows again the downloads that ran on while it was not running; the book list takes those
    // that ended (see the contract's `takeDownloads`). While the app runs, it follows each download that it starts to
    // its end.
    downloads.resume().catch((e) => console.warn("Could not follow the downloads that ran on.", e));

    downloads.setInBackground(AppState.currentState === "background");

    const appState = AppState.addEventListener("change", (state) => {
        const active = state === "active";
        if (active) {
            importArrived();
            usbPoll.start();
        } else usbPoll.stop();
        // As in the existing Bloom Reader, the phone stops listening for books over WiFi while the app is in the
        // background.
        wifiReceiver.appStateChanged(state);
        // As in the existing Bloom Reader's onResume, the system bars are set again for the open book each time the app
        // comes back to the front. The book list hears of each change, so that the open book pauses as in the existing
        // Bloom Reader's onPause, which Android calls also when the app is in split screen and another app's window, or
        // a dialog over the app, takes the front.
        if (active) readerScreen.appResumed();
        sendEvent(transport, "appActive", { active });
        // The user cannot see what the page shows while the app is in the background, so what ended meanwhile waits.
        downloads.setInBackground(state === "background");
    });

    // The files that other apps send: the one that started the app, and each one sent since, also before this listens.
    // Each is added as it arrives, and the book list shows what became of it. As in the existing Bloom Reader, a file
    // sent since brings the book list to the front.
    const sentFiles = createSentFiles({
        importFile: fileOpener.importFile,
        fileSent: arrivals.fileSent,
        removeCopy: (url) => {
            if (isInboxCopy(url, Paths.document.uri)) safeUnlink(url);
        },
        activityRecreated,
        takeSentUrls,
        storage: AsyncStorage,
        showBookList: () => {
            host.showBookList();
            // The page may not have loaded yet, or not have asked yet for a book to open again.
            bookReopener.closed().catch((e) => console.warn("Could not forget the open book.", e));
            sendEvent(transport, "closeBook", {});
        },
    });
    Linking.getInitialURL()
        .then(sentFiles.appStarted)
        .catch((e) => console.warn("Could not read the file that started the app.", e));
    const received = (url?: string) =>
        sentFiles.received(url).catch((e) => console.warn("Could not add the files that other apps sent.", e));
    received();
    const sentUrls = Linking.addEventListener("url", ({ url }) => received(url));

    // modules/app-origin reports the console errors of every frame, which react-native-webview's own script cannot
    // reach in a book's activities.
    const stopConsoleErrors = onConsoleError(consoleErrors);

    // The handlers read the collection when each request arrives.
    const server = createServer(transport, bridgeHandlers(getCurrentCollection, host), bridgeEventHandlers);

    return () => {
        stopCollectionChanges();
        appState.remove();
        usbPoll.stop();
        wifiReceiver.stop();
        sentUrls.remove();
        stopConsoleErrors();
        server.close();
    };
}
