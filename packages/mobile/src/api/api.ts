import type { FrontendEventHandlers, Handlers } from "bloom-reader-shared/bridge/contract";
import type { StoredCollection } from "bloom-reader-shared/books/storedCollection";
import { sendAllEvents } from "../analytics/analytics";
import {
    checkLocationAnalytics,
    readingReport,
    showsLocationCheck,
    statsId,
} from "../analytics/appAnalytics";
import {
    arrivals,
    bloomFolder,
    bookReopener,
    downloads,
    fileOpener,
    lostBooks,
    reader,
    readerScreen,
    wifiReceiver,
} from "../host/services";
import * as Linking from "expo-linking";
import * as MailComposer from "expo-mail-composer";
import { deleteBookOrShelf, syncCollectionAndFetch } from "../models/BookCollection";
import * as BookStorage from "../storage/BookStorage";
import { safeOpenBookForReading } from "../storage/BookStorage";
import { sdCardBooks } from "../storage/sdCard";
import { sharing } from "../storage/sharing";
import { Platform } from "react-native";
import { appCapabilities } from "../util/appCapabilities";
import { appVersion } from "../util/appVersion";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import { emailErrorLog } from "../util/emailErrorLog";
import { errorLogFile, writeToErrorLog } from "../util/ErrorLog";
import { findHtmFile } from "../util/FileUtil";
import { WebviewUtil } from "../util/WebviewUtil";
import { pages } from "../util/appOriginModule";
import { bookIdFor, bookPathFor, frontendCollection } from "./bookIds";

/** The requests that WebviewHost answers itself, because they change what it shows. */
type HostHandlers = Pick<Handlers, "showBookList" | "setHandlesBack" | "setDownloadStripShown">;

/** Sends the open book's reading report, gives the screen back to the book list, and marks no book open. */
function endReading() {
    readingReport.bookClosed();
    readerScreen.bookClosed();
    reader.open = false;
}

/** Ends the reading of the book that the user closed, and forgets the book so that a later start does not open it again. */
function closeBook() {
    endReading();
    bookReopener.closed().catch((e) => console.warn("Could not forget the closed book.", e));
}

/**
 * What the host does when the page process of the app's WebView ends, before a new WebView loads the book list afresh:
 * the reading of the open book, if any, ends, with its reading report, and unless the page crashed, the new book list
 * opens that book again (see takeBookToReopen). The screen that receives books over WiFi is gone.
 */
export function appPageEnded(crashed: boolean) {
    wifiReceiver.stop();
    endReading();
    bookReopener.pageEnded(crashed).catch((e) => console.warn("Could not forget the open book.", e));
}

/**
 * The native host's answers to the frontend's requests (see the contract in packages/shared/src/bridge).
 * @param getCollection Gives the collection as it is when a request arrives (getCurrentCollection in
 * models/BookCollection.ts), so an answer never holds a collection older than the last write.
 */
export function bridgeHandlers(
    getCollection: () => StoredCollection,
    hostMethods: HostHandlers
): Handlers {
    const findBook = (bookId: string) => {
        const path = bookPathFor(bookId);
        return getCollection().books.find((book) => book.filepath === path);
    };
    const findShelf = (shelfId: string) =>
        getCollection().shelves.find((shelf) => shelf.id === shelfId);
    return {
        ...hostMethods,
        cancelDownloads: downloads.cancelAll,
        takeDownloads: downloads.take,
        takeArrivals: arrivals.take,
        openFileFromDevice: fileOpener.pickAndImport,
        startWifiReceive: wifiReceiver.start,
        stopWifiReceive: wifiReceiver.stop,
        getOldBloomFolder: lostBooks.getOldBloomFolder,
        requestOldBloomFolderPermission: async () => ({ granted: await bloomFolder.requestPermission() }),
        getStartFolderRequest: async () => ({ request: (await statsId.needsBloomFolder()) ? "statsId" : "none" }),
        // Once the app may read the `Bloom` folder, the Stats ID in its deviceId.json is read, as the existing Bloom
        // Reader reads it once the folder is granted, whichever request granted it. The page does not wait for it.
        importLostBooks: async (params) => {
            const result = await lostBooks.importLostBooks(params);
            if (result.outcome === "searched")
                statsId.get().catch((e) => console.warn("Could not read the Stats ID.", e));
            return result;
        },
        trackEvent: ({ event, params }) => readingReport.send(event, params),
        updateReadingReport: ({ event, params }) => readingReport.updateProgress(event, params),
        bookClosed: closeBook,
        setBookOrientation: (properties) => readerScreen.bookProperties(properties),
        setNavBarShowing: ({ showing }) => readerScreen.navBar(showing),
        closeKeyboard: async () => {
            await bloomReaderAndroid?.hideKeyboard();
        },
        getBookCollection: () => frontendCollection(getCollection()),
        // openBook needs only the book's path, so the book opens without waiting for the sync at start-up.
        takeBookToReopen: async () => {
            const book = await bookReopener.take();
            return book ? { bookId: bookIdFor(book.path), shelfIds: book.shelfIds } : { bookId: null, shelfIds: [] };
        },
        getSdCardOffer: sdCardBooks.getOffer,
        // The collection's listeners send the frontend the collection with the card's books.
        showBooksOnSdCard: () => sdCardBooks.showBooks(syncCollectionAndFetch),
        getAppVersion: () => ({ version: appVersion(), ...appCapabilities(Platform.OS, showsLocationCheck()) }),
        sendReadingStats: async () => ({ allSent: await sendAllEvents() }),
        getStatsId: async () => ({ statsId: (await statsId.get()) ?? null }),
        setStatsId: (id) => statsId.set(id),
        checkLocationAnalytics: () => checkLocationAnalytics(),
        // As in the existing Bloom Reader, a link that no app can open does nothing.
        openExternally: async ({ url }) => {
            try {
                await Linking.openURL(url);
            } catch (e) {
                console.warn(`Could not open ${url}.`, e);
            }
        },
        getThumbnail: async ({ bookId }) => {
            const thumbPath = findBook(bookId)?.thumbPath;
            if (!thumbPath) throw new Error("The book has no thumbnail.");
            return { url: pages.thumbnailUrl(thumbPath) ?? (await BookStorage.thumbnailUrl(thumbPath)) };
        },
        // The collection's listeners send the frontend the collection without the book.
        deleteBook: async ({ bookId }) => {
            const book = findBook(bookId);
            if (!book) throw new Error("The book is not in the collection.");
            await deleteBookOrShelf(book);
        },
        // Deletes what is on the shelf too, as the existing Bloom Reader does.
        deleteShelf: async ({ shelfId }) => {
            const shelf = findShelf(shelfId);
            if (!shelf) throw new Error("The shelf is not in the collection.");
            await deleteBookOrShelf(shelf);
        },
        shareBook: async ({ bookId, dialogTitle }) => {
            const book = findBook(bookId);
            if (!book) throw new Error("The book is not in the collection.");
            sharing.shareBook(book.filepath, dialogTitle);
        },
        shareBundle: async ({ bookIds, shelfIds, dialogTitle }) => {
            const paths = [
                ...bookIds.map((bookId) => {
                    const book = findBook(bookId);
                    if (!book) throw new Error("A book is not in the collection.");
                    return book.filepath;
                }),
                ...shelfIds.map((shelfId) => {
                    const shelf = findShelf(shelfId);
                    if (!shelf) throw new Error("A shelf is not in the collection.");
                    return shelf.filepath;
                }),
            ];
            return sharing.shareBundle(paths, dialogTitle);
        },
        cancelShareBundle: () => sharing.cancelBundle(),
        shareApp: ({ dialogTitle }) => sharing.shareApp(dialogTitle),
        shareText: (options) => sharing.shareText(options),
        emailErrorLog: () => emailErrorLog(MailComposer.composeAsync, errorLogFile()),
        openBook: async ({ bookId, shelfIds }) => {
            const bookPath = bookPathFor(bookId);
            const unzippedBookFolder = await safeOpenBookForReading(bookPath);
            const htmFilename = findHtmFile(unzippedBookFolder);
            readingReport.bookOpened();
            readerScreen.bookOpened();
            reader.open = true;
            bookReopener.opened({ path: bookPath, shelfIds }).catch((e) => console.warn("Could not keep the open book's path.", e));
            return { url: pages.openBookFileUrl(unzippedBookFolder, htmFilename) };
        },
    };
}

export const bridgeEventHandlers: FrontendEventHandlers = {
    consoleLog: ({ logLevel, message, optionalParams }) => {
        // The page's errors go to the error log, as the existing Bloom Reader logs Bloom Player's console errors.
        if (logLevel === "error") {
            writeToErrorLog(["[WEBVIEW]", message, ...(optionalParams ?? [])].map(logText).join(" "));
        }
        if (optionalParams?.length) {
            WebviewUtil.log(logLevel, message, ...optionalParams, "[WEBVIEW]");
        } else {
            WebviewUtil.log(logLevel, "[WEBVIEW]", message);
        }
    },
};

/** Something that a page logged, as text: a string as it is, anything else as JSON. */
function logText(value: unknown): string {
    if (typeof value === "string") return value;
    try {
        return JSON.stringify(value) ?? String(value);
    } catch {
        return String(value);
    }
}
