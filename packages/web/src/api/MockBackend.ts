import { Handlers } from "bloom-reader-shared/dist/bridge/contract";
import { createServer } from "bloom-reader-shared/dist/bridge/server";
import { Transport } from "bloom-reader-shared/dist/bridge/transport";
import { version as webVersion } from "../../package.json";

/**
 * Makes local development (on a computer's browser) easier, independent of the backend.
 * Not necessary when you're testing in conjunction with a backend, and definitely don't use it in production.
 * Hack up the handlers to simulate whatever responses you want the backend to provide.
 */
export function startMockBackend(transport: Transport) {
    console.info("Starting the mock backend");
    createServer(transport, mockHandlers);
}

/** The mock collection's one book, which the mock-data script extracts into a folder beside its .bloompub file. */
const mockBook = {
    id: "the-moon-and-the-cap",
    bookFolder: "../mock-data/Books/The_Moon_and_the_Cap",
    htmlFile: "The Moon and the Cap.htm",
};

const mockHandlers: Handlers = {
    getBookCollection: () => ({
        books: [
            {
                id: mockBook.id,
                title: "The Moon and the Cap",
                allTitles: {
                    bo: "ཟླ་དཀར་དང་ཞྭ་མོ།།",
                    en: "The Moon and the Cap",
                    fr: "La lune et la casquette",
                },
                tags: ["topic:Story Book"],
                features: ["activity", "quiz"],
                hasThumbnail: true,
                modifiedAt: 1693406201.6894588,
            },
            // Books with no files, which show the list's order, a book with no thumbnail, the speaker icon, a title
            // that wraps, and books on a shelf and on a shelf inside it. Only the book above opens.
            ...(
                [
                    ["Book 10", [], []],
                    ["book 2", [], []],
                    [
                        "A talking book with a title long enough to wrap onto a second line",
                        ["talkingBook"],
                        [],
                    ],
                    ["Elephant", [], ["bookshelf:animals"]],
                    ["Owl", [], ["bookshelf:birds"]],
                ] as const
            ).map(([title, features, tags]) => ({
                id: title,
                title,
                allTitles: {},
                tags: [...tags],
                features: [...features],
                hasThumbnail: false,
                modifiedAt: 1,
            })),
        ],
        shelves: [
            {
                id: "animals",
                label: [{ en: "Animals", fr: "Animaux" }],
                name: "Animals",
                color: "ffcc00",
                tags: [],
            },
            {
                id: "birds",
                label: [{ en: "Birds", fr: "Oiseaux" }],
                name: "Birds",
                color: "1d4f91",
                tags: ["bookshelf:animals"],
            },
        ],
    }),

    getThumbnail: ({ bookId }) => ({
        url: `${mockBookFolder(bookId).href}/thumbnail.jpg`,
    }),

    openBook: ({ bookId }) => ({
        url: `${mockBookFolder(bookId).href}/${encodeURIComponent(
            mockBook.htmlFile
        )}`,
    }),

    showBookList: () => {
        throw new Error("The mock backend does not show the book list.");
    },

    // The mock backend downloads nothing.
    cancelDownloads: () => {},

    // The mock backend's collection is fixed, so it deletes nothing.
    deleteBook: ({ bookId }) =>
        console.info(`The mock backend does not delete "${bookId}".`),
    deleteShelf: ({ shelfId }) =>
        console.info(`The mock backend does not delete shelf "${shelfId}".`),
    // A browser has no Back button that the mock backend could answer.
    setHandlesBack: () => {},
    // A browser shows the book list alone, so the strip needs no room.
    setDownloadStripShown: () => {},

    // The web app's own version, since a browser has no app to ask. The mock backend stands in for the Android app,
    // so it has every feature that the drawer offers, each of which it only logs, and the Android app's store page.
    getAppVersion: () => ({
        version: webVersion,
        features: ["receiveOverWifi", "receiveOverUsb", "shareApp", "findLostBooks", "readingStats"],
        storeUrl: "https://play.google.com/store/apps/details?id=org.sil.bloom.reader",
    }),
    openExternally: ({ url }) => {
        window.open(url, "_blank", "noopener");
    },
    // A browser sends the mock backend no files, and it has no file picker or Bloom folder.
    takeArrivals: () => [],
    openFileFromDevice: () => {
        console.info("The mock backend opens no files.");
        return { outcome: "none" };
    },
    // A browser cannot listen for Bloom Editor.
    startWifiReceive: () => console.info("The mock backend receives no books over WiFi."),
    stopWifiReceive: () => {},
    // A browser has no share sheet that the mock backend could show.
    shareBook: ({ bookId }) => console.info(`The mock backend does not share "${bookId}".`),
    shareBundle: ({ bookIds, shelfIds }) => {
        console.info("The mock backend does not share", { bookIds, shelfIds });
        return { cancelled: false };
    },
    cancelShareBundle: () => {},
    shareApp: () => console.info("The mock backend does not share the app."),
    shareText: ({ text }) => console.info(`The mock backend does not share: ${text}`),
    emailErrorLog: () => console.info("The mock backend has no error log to email."),
    // The mock backend sends no analytics, so none wait.
    sendReadingStats: () => ({ allSent: true }),
    // A browser has no Bloom folder, and the mock backend no folder picker.
    getOldBloomFolder: () => ({ exists: false, hasAccess: false }),
    takeFirstRunOffer: () => ({ offer: false }),
    importLostBooks: () => {
        console.info("The mock backend finds no lost books.");
        return { outcome: "cancelled" };
    },
    // The mock backend keeps no page data and sends no analytics, so a book opens each time as new.
    getPageData: () => ({ pageData: {} }),
    storePageData: ({ key }) => console.info(`The mock backend does not keep page data: ${key}`),
    trackEvent: ({ event }) => console.info(`The mock backend does not send the analytics event "${event}".`),
    updateReadingReport: () => {},
    bookClosed: () => {},
    // The mock backend sends no analytics, so it keeps no Stats ID, and a browser has no Bloom folder.
    getStatsId: () => ({ statsId: null }),
    setStatsId: ({ project, device }) =>
        console.info(`The mock backend keeps no Stats ID: ${device} (${project})`),
    takeStatsFolderRequest: () => ({ ask: false }),
    // A browser has no device location for the mock backend to show.
    showsLocationCheck: () => ({ shown: false }),
    checkLocationAnalytics: () => console.info("The mock backend has no location to check."),
    // A computer's browser does not rotate.
    setBookOrientation: () => {},
    // Nor has it system bars.
    setNavBarShowing: () => {},
    // A computer has no on-screen keyboard to close.
    closeKeyboard: () => {},
    // A computer's browser has no SD card for the mock backend to offer.
    getSdCardOffer: () => ({ offer: false }),
    showBooksOnSdCard: () => ({ offer: false }),
};

function mockBookFolder(bookId: string): URL {
    if (bookId !== mockBook.id) {
        throw new Error(`The mock backend has no book "${bookId}".`);
    }
    return new URL(mockBook.bookFolder, window.location.href);
}
