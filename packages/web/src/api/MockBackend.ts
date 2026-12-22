import type { Handlers } from "bloom-reader-shared/bridge/contract";
import { noFeatureHandlers } from "bloom-reader-shared/bridge/noFeatureHandlers";
import { createServer } from "bloom-reader-shared/bridge/server";
import { Transport } from "bloom-reader-shared/bridge/transport";
import { LIBRARY_URL } from "bloom-reader-shared/constants/libraryUrl";
import { version as webVersion } from "../../package.json";
import { androidAppVersion } from "./androidAppVersion";

/**
 * Makes local development (on a computer's browser) easier, independent of the backend.
 * Not necessary when you're testing in conjunction with a backend. Only a development build has it (see backend.ts).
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

/** The handlers for the features that the mock backend lacks, each of which logs that the frontend called it. */
const loggedNoFeatureHandlers = Object.fromEntries(
    Object.entries(noFeatureHandlers).map(([method, handler]) => [
        method,
        (params: unknown) => {
            console.debug(`The mock backend does nothing for ${method}.`, params);
            return (handler as (params: unknown) => unknown)(params);
        },
    ])
) as typeof noFeatureHandlers;

const mockHandlers: Handlers = {
    ...loggedNoFeatureHandlers,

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

    // In a tab of its own, as a browser has no app to show Bloom Library in.
    openLibrary: () => {
        window.open(LIBRARY_URL, "_blank", "noopener");
    },

    // The mock backend's collection is fixed, so it deletes nothing.
    deleteBook: ({ bookId }) =>
        console.info(`The mock backend does not delete "${bookId}".`),
    deleteShelf: ({ shelfId }) =>
        console.info(`The mock backend does not delete shelf "${shelfId}".`),
    // The web app's own version, since a browser has no app to ask. The mock backend stands in for the Android app,
    // so it has every feature that the drawer offers, each of which it only logs, and the Android app's store page.
    getAppVersion: () => androidAppVersion(webVersion),
    openExternally: ({ url }) => {
        window.open(url, "_blank", "noopener");
    },
    // A browser has no share sheet that the mock backend could show.
    shareBook: ({ bookId }) => console.info(`The mock backend does not share "${bookId}".`),
    shareBundle: ({ bookIds, shelfIds }) => {
        console.info("The mock backend does not share", { bookIds, shelfIds });
        return { cancelled: false };
    },
    cancelShareBundle: () => {},
    shareText: ({ text }) => console.info(`The mock backend does not share: ${text}`),
    emailErrorLog: () => console.info("The mock backend has no error log to email."),
};

function mockBookFolder(bookId: string): URL {
    if (bookId !== mockBook.id) {
        throw new Error(`The mock backend has no book "${bookId}".`);
    }
    return new URL(mockBook.bookFolder, window.location.href);
}
