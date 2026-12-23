import path from "node:path";
import { unzippedPath } from "./bookFiles";
import type { OpenBook } from "./openBook";
import { serveFile } from "./serveFile";

/** The app's own URL scheme. Pages under it can reach only the files that createSchemeHandler gives. */
export const SCHEME = "bloomreader";
/** The origin of the book list and Bloom Player. Only its pages get the bridge to the main process. */
export const APP_ORIGIN = `${SCHEME}://app`;
/** The origin of the open book, apart from the app's pages, so that a script in an activity's frame cannot reach them. */
export const BOOK_ORIGIN = `${SCHEME}://book`;

/** What the scheme needs so that Chromium treats it as it does https: origins, fetch, media that streams, and scripts kept compiled. */
export const schemePrivileges = {
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true },
};

/** The folders that the scheme serves. */
export type ServedFolders = {
    /** The frontend that packages/web builds, with Bloom Player in it. */
    web: string;
    /** The bar over Bloom Library. */
    libraryBar: string;
    fonts: string;
    thumbnails: string;
    /** The files extracted from the book that shows, in a folder of its own for each opening. */
    openBooks: string;
};

const FONT_FILES = [
    "Andika-Regular.woff2",
    "Andika-Bold.woff2",
    "Andika-Italic.woff2",
    "Andika-BoldItalic.woff2",
    "ABeeZee-Regular.woff2",
    "ABeeZee-Italic.woff2",
];
/** The font file for each name that Bloom Player, and older books, may ask for. */
const FONT_NAMES: Record<string, string> = {
    Andika: "Andika-Regular.woff2",
    "Andika Bold": "Andika-Bold.woff2",
    "Andika Italic": "Andika-Italic.woff2",
    "Andika Bold Italic": "Andika-BoldItalic.woff2",
};

/**
 * The font file for a name asked for under `host/fonts/`: a file's own name, as Bloom writes it in a book's styles, or a
 * font's name, as Bloom Player asks. Andika took the place of Andika New Basic, so it answers for both.
 */
export function fontFile(name: string): string | undefined {
    if (FONT_FILES.includes(name)) return name;
    const fontName = name.replace(/^Andika New Basic/, "Andika");
    return Object.hasOwn(FONT_NAMES, fontName) ? FONT_NAMES[fontName] : undefined;
}

const PICTURE = /\.(?:png|jpe?g|gif|webp|bmp)$/i;
const HOST_FONTS = /(?:^|\/)host\/fonts\/([^/]+)$/;

/**
 * The file for a URL of the scheme, or undefined for a URL that it does not serve: another host, a font that the app
 * does not have, or a path that leads out of its folder, such as with ".." or a drive's letter, which a URL can carry
 * encoded.
 */
export function fileFor(url: URL, folders: ServedFolders): string | undefined {
    let urlPath: string;
    try {
        urlPath = decodeURIComponent(url.pathname).replace(/^\//, "");
    } catch {
        return undefined;
    }
    const inFolder = (folder: string, relativePath: string) => {
        const file = path.resolve(folder, relativePath);
        return file.startsWith(path.resolve(folder) + path.sep) ? file : undefined;
    };
    if ((url.host !== "app" && url.host !== "book") || /^[a-z]:/i.test(urlPath)) return undefined;
    const fontAsked = HOST_FONTS.exec(urlPath);
    if (fontAsked) {
        const font = fontFile(fontAsked[1]);
        return font && path.join(folders.fonts, font);
    }
    if (url.host === "book") return inFolder(folders.openBooks, unzippedPath(urlPath));
    const [top, ...rest] = urlPath.split("/");
    // A book names its thumbnail, so only a picture is served: a page here would run as one of the app's own.
    if (top === "thumbs") return PICTURE.test(urlPath) ? inFolder(folders.thumbnails, rest.join("/")) : undefined;
    if (top === "library-bar") return inFolder(folders.libraryBar, rest.join("/"));
    return inFolder(folders.web, urlPath);
}

/**
 * Bloom Player puts a book's HTML into its own page, which has the origin of the book list. With this policy that page
 * runs no script that is written in the HTML, such as an `onerror`. It does run script files: the app's own, and those
 * of the book, because a book can bring a file for an activity of its own, which Bloom Player imports through a `blob:`
 * script. Such a file has the rights of the book list. An activity that has a frame of its own runs there, on the book's
 * origin. AppOrigin.kt has the same policy on Android.
 */
const PAGE_HEADERS = { "Content-Security-Policy": `script-src 'self' blob: ${BOOK_ORIGIN}` };
/**
 * The book list's page goes without the policy, because it has scripts in its HTML; it shows no HTML of a book. Every
 * other URL of the app's origin gets the policy, so that a book cannot show Bloom Player without it by spelling its URL
 * in another way.
 */
const BOOK_LIST_PATH = "/index.html";

const BOOK_HEADERS = {
    // Bloom Player, on the app's origin, reads the book's files with scripts.
    "Access-Control-Allow-Origin": APP_ORIGIN,
    "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range",
};

function headersFor({ host, pathname }: URL): Record<string, string> | undefined {
    if (host === "book") return BOOK_HEADERS;
    return pathname === BOOK_LIST_PATH ? undefined : PAGE_HEADERS;
}

/** Makes the function that answers every request for the scheme. It serves the open book's files as it extracts them. */
export function createSchemeHandler(folders: ServedFolders, openBook: Pick<OpenBook, "extract">) {
    return async (request: Request): Promise<Response> => {
        const url = new URL(request.url);
        const headers = headersFor(url);
        const file = fileFor(url, folders);
        // A file that cannot be extracted is answered as one that the book does not have.
        if (file && url.host === "book")
            await openBook.extract(file).catch((e) => console.warn(`Could not extract ${file}.`, e));
        return file ? serveFile(file, request, headers) : new Response(null, { status: 403, headers });
    };
}

/** Whether a URL is in the app, rather than on the network or the disk. */
function isInApp(url: string): boolean {
    return [`${SCHEME}:`, "data:", "blob:", "about:", "devtools:"].includes(new URL(url).protocol);
}

/** Whether a URL is a file of the app's own origin. */
function isOfAppOrigin(url: string): boolean {
    const { protocol, host } = new URL(url);
    return `${protocol}//${host}` === APP_ORIGIN;
}

/**
 * Whether a frame may make a request. A book, which anyone may have made, gets nothing from the network or the disk, as
 * in the existing Bloom Reader, and its own frames get no file of the app's origin. Chromium does not apply CORS to an
 * app's own scheme, so nothing else keeps them from reading one.
 * @param by Whether the request is for the page of a frame, which mayNavigate judges, and the origin of the frame that
 * asks, or undefined when no frame does, as for a worker.
 */
export function mayRequest(url: string, by: { forPage: boolean; origin: string | undefined }): boolean {
    return isInApp(url) && (by.forPage || by.origin === APP_ORIGIN || !isOfAppOrigin(url));
}

/**
 * Whether a frame of the window may go to a URL. The window itself stays on the book list, and only the app's own pages
 * show another of them in a frame, so that a book's script cannot put a page of its own in the app's place.
 */
export function mayNavigate(url: string, frame: { isMainFrame: boolean; askedByApp: boolean }): boolean {
    if (frame.isMainFrame || !isInApp(url)) return false;
    return frame.askedByApp || !isOfAppOrigin(url);
}
