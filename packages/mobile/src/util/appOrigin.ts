import { ANDROID_APP_ORIGIN, ANDROID_BOOK_ORIGIN } from "bloom-reader-shared/bridge/webView";
import { decodeIfEncoded, nameFromPath } from "bloom-reader-shared/util/FileUtil";

/** The `nativeID` of the WebView that shows the book list and Bloom Player, by which modules/app-origin knows it. */
export const APP_WEBVIEW_ID = "bloom-reader-app";

/** Where the app's WebView finds the app's pages, the open book and the thumbnails. */
export type AppPages = {
    /** Whether they come from the app's origins, and the WebView then needs no file access. */
    servedByOrigin: boolean;
    /** The folder URL of the book list and Bloom Player. */
    webRoot: string;
    /** The URL of a file of the open book, which is unpacked in `openBookFolder`. */
    openBookFileUrl(openBookFolder: string, fileName: string): string;
    /**
     * The URL of a stored thumbnail, or undefined where it must go to the page as a data: URL. A book keeps its
     * thumbnail's file name when a new version of the book replaces it, so the URL also holds when the book changed, or
     * the page would show the old thumbnail that it has in its cache.
     */
    thumbnailUrl(thumbPath: string, bookModifiedAt: number): string | undefined;
};

/**
 * The URLs of the app's pages, the open book and the thumbnails. On Android, modules/app-origin serves them from the app
 * origin (`origin`), and the open book from an origin of its own (ANDROID_BOOK_ORIGIN). Without that origin, as on iOS,
 * they are file:// URLs, and the thumbnails go as data: URLs, because iOS lets the WebView read only the cache folder.
 * @param origin The origin that modules/app-origin serves, or undefined where it serves none.
 * @param webRootFolder The file:// URL of the folder that holds the book list and Bloom Player.
 */
export function appPages(origin: string | undefined, webRootFolder: string): AppPages {
    if (origin === undefined) {
        return {
            servedByOrigin: false,
            webRoot: webRootFolder,
            openBookFileUrl: (folder, fileName) => `${folder}/${encodeURIComponent(fileName)}`,
            thumbnailUrl: () => undefined,
        };
    }
    if (origin !== ANDROID_APP_ORIGIN) {
        throw new Error(`modules/app-origin serves ${origin}, where the app's scripts expect ${ANDROID_APP_ORIGIN}.`);
    }
    return {
        servedByOrigin: true,
        webRoot: `${origin}/www`,
        openBookFileUrl: (_folder, fileName) => `${ANDROID_BOOK_ORIGIN}/${encodeURIComponent(fileName)}`,
        thumbnailUrl: (thumbPath, bookModifiedAt) => {
            // A file:// URL holds the name percent-encoded, which must not be encoded twice.
            const name = encodeURIComponent(decodeIfEncoded(nameFromPath(thumbPath)));
            return `${origin}/thumbs/${name}?v=${bookModifiedAt}`;
        },
    };
}
