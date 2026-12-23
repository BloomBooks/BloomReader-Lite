import { ANDROID_ORIGINS, IOS_ORIGINS } from "bloom-reader-shared/bridge/webView";
import type { OpenedBook } from "bloom-reader-shared/backend/bookStorage";
import { decodedFileName } from "bloom-reader-shared/util/FileUtil";
import { fileIn } from "bloom-reader-shared/util/Path";

/** The `nativeID` of the WebView that shows the book list and Bloom Player, by which modules/app-origin knows it. */
export const APP_WEBVIEW_ID = "bloom-reader-app";

/** Where the app's WebView finds the app's pages, the open book and the thumbnails. */
export type AppPages = {
    /** The folder URL of the book list and Bloom Player. */
    webRoot: string;
    /** The URL of the open book's HTML file. The book's files are extracted in Locations.OpenBookFolder. */
    openBookUrl(book: OpenedBook): string;
    /**
     * The URL of a stored thumbnail. A book keeps its thumbnail's file name when a new version of the book replaces it,
     * so the URL also holds when the book changed, or the page would show the old thumbnail that it has in its cache.
     */
    thumbnailUrl(thumbPath: string, bookModifiedAt: number): string;
};

/**
 * The URLs of the app's pages, the open book and the thumbnails, which modules/app-origin serves: the open book from an
 * origin of its own, and the others from the app origin.
 * @param origin The app origin that modules/app-origin serves.
 */
export function appPages(origin: string): AppPages {
    const origins = [ANDROID_ORIGINS, IOS_ORIGINS].find(({ app }) => app === origin);
    if (!origins) throw new Error(`modules/app-origin serves ${origin}, which the app's scripts do not know.`);
    return {
        webRoot: `${origins.app}/www`,
        openBookUrl: ({ folderName, htmlFile }) => fileIn(`${origins.book}/${folderName}`, htmlFile),
        thumbnailUrl: (thumbPath, bookModifiedAt) => {
            // A file:// URL holds the name percent-encoded, which must not be encoded twice.
            const name = encodeURIComponent(decodedFileName(thumbPath));
            return `${origins.app}/thumbs/${name}?v=${bookModifiedAt}`;
        },
    };
}
