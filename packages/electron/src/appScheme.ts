import path from "node:path";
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
    /** The unpacked books that show, each in a folder of its own. */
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
 * encoded. No file of the app or of a book has a colon in its name, because Windows allows none.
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
    if ((url.host !== "app" && url.host !== "book") || urlPath.includes(":")) return undefined;
    const fontAsked = HOST_FONTS.exec(urlPath);
    if (fontAsked) {
        const font = fontFile(fontAsked[1]);
        return font && path.join(folders.fonts, font);
    }
    if (url.host === "book") return inFolder(folders.openBooks, urlPath);
    const [top, ...rest] = urlPath.split("/");
    // A book names its thumbnail, so only a picture is served: a page here would run as one of the app's own.
    if (top === "thumbs") return PICTURE.test(urlPath) ? inFolder(folders.thumbnails, rest.join("/")) : undefined;
    if (top === "library-bar") return inFolder(folders.libraryBar, rest.join("/"));
    return inFolder(folders.web, urlPath);
}

/** Makes the function that answers every request for the scheme. */
export function createSchemeHandler(folders: ServedFolders) {
    return async (request: Request): Promise<Response> => {
        const url = new URL(request.url);
        // Bloom Player, on the app's origin, reads the book's files with scripts.
        const headers =
            url.host === "book"
                ? {
                      "Access-Control-Allow-Origin": APP_ORIGIN,
                      "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range",
                  }
                : undefined;
        const file = fileFor(url, folders);
        return file ? serveFile(file, request, headers) : new Response(null, { status: 403, headers });
    };
}

/**
 * Whether the app's pages may make a request. A book, which anyone may have made, gets nothing from the network or the
 * disk, as in the existing Bloom Reader.
 */
export function mayRequest(url: string): boolean {
    return [`${SCHEME}:`, "data:", "blob:", "about:", "devtools:"].includes(new URL(url).protocol);
}

/**
 * Whether a frame of the window may go to a URL. The window itself stays on the book list, and only the app's own pages
 * show another of them in a frame, so that a book's script cannot put a page of its own in the app's place.
 */
export function mayNavigate(url: string, frame: { isMainFrame: boolean; askedByApp: boolean }): boolean {
    if (frame.isMainFrame || !mayRequest(url)) return false;
    return frame.askedByApp || new URL(url).host !== new URL(APP_ORIGIN).host;
}
