import type { FrontendEventHandlers, Handlers } from "@shared/bridge/contract";
import type { StoredCollection } from "@shared/books/storedCollection";
import { useContext, useMemo } from "react";
import { BloomContext } from "../BloomContext";
import * as BookStorage from "../storage/BookStorage";
import { safeOpenBookForReading } from "../storage/BookStorage";
import { findHtmFile } from "../util/FileUtil";
import { WebviewUtil } from "../util/WebviewUtil";
import { bookPathFor, frontendCollection } from "./bookIds";

/** The native host's answers to the frontend's requests (see the contract in packages/shared/src/bridge). */
export function useBridgeHandlers(showBookList: () => void): Handlers {
    const { bookCollection } = useContext(BloomContext);
    return useMemo(
        () => bridgeHandlers(bookCollection, showBookList),
        [bookCollection, showBookList]
    );
}

export function bridgeHandlers(
    bookCollection: StoredCollection,
    showBookList: () => void
): Handlers {
    return {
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
        deleteBook: () => {
            throw new Error("Deleting a book is not implemented yet.");
        },
        showBookList,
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
