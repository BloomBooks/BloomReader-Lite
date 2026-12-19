import type { FrontendEventHandlers, Handlers } from "@shared/bridge/contract";
import type { StoredCollection } from "@shared/books/storedCollection";
import { useContext, useMemo } from "react";
import { BloomContext } from "../BloomContext";
import * as BookStorage from "../storage/BookStorage";
import { safeOpenBookForReading } from "../storage/BookStorage";
import { findHtmFile } from "../util/FileUtil";
import { WebviewUtil } from "../util/WebviewUtil";
import { bookPathFor, frontendCollection } from "./bookIds";

/** The requests that WebviewHost answers itself, because they change what it shows or ask about its downloads. */
export type HostHandlers = Pick<
    Handlers,
    "showBookList" | "getDownloads" | "cancelDownloads" | "showToast"
>;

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
    hostHandlers: HostHandlers
): Handlers {
    return {
        ...hostHandlers,
        getBookCollection: () => frontendCollection(bookCollection),
        getThumbnail: async ({ bookId }) => {
            const path = bookPathFor(bookId);
            const thumbPath = bookCollection.books.find(
                (book) => book.filepath === path
            )?.thumbPath;
            if (!thumbPath) throw new Error("The book has no thumbnail.");
            return { url: await BookStorage.thumbnailUrl(thumbPath) };
        },
        openBook: async ({ bookId }) => {
            const unzippedBookFolder = await safeOpenBookForReading(
                bookPathFor(bookId)
            );
            const htmFilename = findHtmFile(unzippedBookFolder);
            // When it didn't have the file:// protocol, it generated "network error"
            return {
                url: `${unzippedBookFolder}/${encodeURIComponent(htmFilename)}`,
            };
        },
    };
}

export const bridgeEventHandlers: FrontendEventHandlers = {
    consoleLog: ({ logLevel, message, optionalParams }) => {
        if (optionalParams?.length) {
            WebviewUtil.log(logLevel, message, ...optionalParams, "[WEBVIEW]");
        } else {
            WebviewUtil.log(logLevel, "[WEBVIEW]", message);
        }
    },
};
