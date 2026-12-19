import type { FrontendEventHandlers, Handlers } from "@shared/bridge/contract";
import type { StoredCollection } from "@shared/books/storedCollection";
import { useContext, useMemo } from "react";
import { BloomContext } from "../BloomContext";
import { deleteBookOrShelf } from "../models/BookCollection";
import * as BookStorage from "../storage/BookStorage";
import { safeOpenBookForReading } from "../storage/BookStorage";
import { findHtmFile } from "../util/FileUtil";
import { WebviewUtil } from "../util/WebviewUtil";
import { bookPathFor, frontendCollection } from "./bookIds";

/** The requests that WebviewHost answers itself, because they change what it shows or ask about its downloads. */
export type HostHandlers = Pick<
    Handlers,
    | "showBookList"
    | "getDownloads"
    | "cancelDownloads"
    | "showToast"
    | "setSelecting"
>;

/** The native host's answers to the frontend's requests (see the contract in packages/shared/src/bridge). */
export function useBridgeHandlers(
    hostHandlers: HostHandlers,
    bookOpened: (bookPath: string) => void
): Handlers {
    const { bookCollection } = useContext(BloomContext);
    return useMemo(
        () => bridgeHandlers(bookCollection, hostHandlers, bookOpened),
        [bookCollection, hostHandlers, bookOpened]
    );
}

/**
 * @param bookOpened Told the file path of each book that openBook unpacks, which Bloom Player shows next.
 */
export function bridgeHandlers(
    bookCollection: StoredCollection,
    hostHandlers: HostHandlers,
    bookOpened: (bookPath: string) => void = () => {}
): Handlers {
    const findBook = (bookId: string) => {
        const path = bookPathFor(bookId);
        return bookCollection.books.find((book) => book.filepath === path);
    };
    return {
        ...hostHandlers,
        getBookCollection: () => frontendCollection(bookCollection),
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
        if (optionalParams?.length) {
            WebviewUtil.log(logLevel, message, ...optionalParams, "[WEBVIEW]");
        } else {
            WebviewUtil.log(logLevel, "[WEBVIEW]", message);
        }
    },
};
