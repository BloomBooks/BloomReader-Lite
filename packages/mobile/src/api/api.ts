import type { FrontendEventHandlers, Handlers } from "@shared/bridge/contract";
import type { BookCollection } from "@shared/models/BookCollection";
import * as BookStorage from "../storage/BookStorage";
import { safeOpenBookForReading } from "../storage/BookStorage";
import { findHtmFile } from "../util/FileUtil";
import { WebviewUtil } from "../util/WebviewUtil";

/**
 * The native host's answers to the frontend's requests (see the contract in packages/shared/src/bridge).
 * @param getCollection Gives the collection as it is when a request arrives (getCurrentCollection in
 * models/BookCollection.ts), so an answer never holds a collection older than the last write.
 */
export function bridgeHandlers(
    getCollection: () => BookCollection,
    showBookList: () => void
): Handlers {
    return {
        getBookCollection: () => getCollection(),
        getThumbnail: async ({ thumbPath }) => {
            const thumbnail = await BookStorage.getThumbnail(thumbPath);
            if (!thumbnail) throw new Error("The book has no thumbnail.");
            return thumbnail;
        },
        openBook: async ({ bookPath }) => {
            const unzippedBookFolder = await safeOpenBookForReading(bookPath);
            const htmFilename = findHtmFile(unzippedBookFolder);
            // When it didn't have the file:// protocol, it generated "network error"
            return {
                url: `${unzippedBookFolder}/${encodeURIComponent(htmFilename)}`,
            };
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
