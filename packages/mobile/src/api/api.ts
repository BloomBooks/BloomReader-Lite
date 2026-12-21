import type { FrontendEventHandlers, Handlers } from "@shared/bridge/contract";
import type { StoredCollection } from "@shared/books/storedCollection";
import { useContext, useMemo } from "react";
import { BloomContext } from "../BloomContext";
import { sendAllEvents } from "../analytics/analytics";
import * as Linking from "expo-linking";
import * as MailComposer from "expo-mail-composer";
import { deleteBookOrShelf } from "../models/BookCollection";
import * as BookStorage from "../storage/BookStorage";
import { safeOpenBookForReading } from "../storage/BookStorage";
import { sharing } from "../storage/sharing";
import { appVersion } from "../util/appVersion";
import { emailErrorLog } from "../util/emailErrorLog";
import { errorLogFile, writeToErrorLog } from "../util/ErrorLog";
import { findHtmFile } from "../util/FileUtil";
import { WebviewUtil } from "../util/WebviewUtil";
import { bookPathFor, frontendCollection } from "./bookIds";

/**
 * The requests that WebviewHost answers itself, because they change what it shows or ask about its downloads, the
 * files that other apps send it or the books that arrive over WiFi, and `bookOpened`, which is told the file path of each book that openBook unpacks,
 * the book that Bloom Player shows next.
 */
export type HostHandlers = Pick<
    Handlers,
    | "showBookList"
    | "getDownloads"
    | "cancelDownloads"
    | "showToast"
    | "setSelecting"
    | "setDrawerOpen"
    | "setShelfOpen"
    | "setReading"
    | "bloomPlayerMessage"
    | "importReceivedFile"
    | "openFileFromDevice"
    | "startWifiReceive"
    | "stopWifiReceive"
    | "getOldBloomFolder"
    | "takeFirstRunOffer"
    | "importLostBooks"
    | "takeArrivedBook"
> & { bookOpened(bookPath: string): void };

/** The native host's answers to the frontend's requests (see the contract in packages/shared/src/bridge). */
export function useBridgeHandlers(hostHandlers: HostHandlers): Handlers {
    const { bookCollection } = useContext(BloomContext);
    return useMemo(
        () => bridgeHandlers(bookCollection, hostHandlers),
        [bookCollection, hostHandlers]
    );
}

export function bridgeHandlers(
    bookCollection: StoredCollection,
    { bookOpened, ...hostMethods }: HostHandlers
): Handlers {
    const findBook = (bookId: string) => {
        const path = bookPathFor(bookId);
        return bookCollection.books.find((book) => book.filepath === path);
    };
    const findShelf = (shelfId: string) =>
        bookCollection.shelves.find((shelf) => shelf.id === shelfId);
    return {
        ...hostMethods,
        getBookCollection: () => frontendCollection(bookCollection),
        getAppVersion: () => ({ version: appVersion() }),
        sendReadingStats: async () => ({ allSent: await sendAllEvents() }),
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
            return { url: await BookStorage.thumbnailUrl(thumbPath) };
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
        openBook: async ({ bookId }) => {
            const bookPath = bookPathFor(bookId);
            const unzippedBookFolder = await safeOpenBookForReading(bookPath);
            const htmFilename = findHtmFile(unzippedBookFolder);
            bookOpened(bookPath);
            // When it didn't have the file:// protocol, it generated "network error"
            return {
                url: `${unzippedBookFolder}/${encodeURIComponent(htmFilename)}`,
            };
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
