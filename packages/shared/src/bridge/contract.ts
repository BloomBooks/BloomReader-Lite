import { z } from "zod";
import { bookCollectionSchema } from "../models/BookCollection";
import { bookSchema, shelfSchema } from "../models/BookOrShelf";

/** SPIKE (player frame): the messages of Bloom Player's that the host handles (see bloomPlayerMessages.ts). */
const bloomPlayerMessageSchema = z.discriminatedUnion("messageType", [
    z.object({ messageType: z.literal("storePageData"), key: z.string(), value: z.unknown() }),
    z.object({
        messageType: z.literal("sendAnalytics"),
        event: z.string(),
        params: z.record(z.string(), z.unknown()),
    }),
    z.object({
        messageType: z.literal("updateBookProgressReport"),
        event: z.string(),
        params: z.record(z.string(), z.unknown()),
    }),
    z.object({ messageType: z.literal("logError"), message: z.string() }),
]);

/** The downloads from Bloom Library that are running. */
const downloadsSchema = z.object({
    /** The title of each, from its file name, as the existing Bloom Reader shows it. */
    titles: z.array(z.string()),
    /** The average of their progress, from 0 to 1. A download whose size is not known yet counts as 0. */
    progress: z.number().min(0).max(1),
});
export type Downloads = z.output<typeof downloadsSchema>;
export const noDownloads: Downloads = { titles: [], progress: 0 };

/**
 * What became of a file that another app sent or that the user picked: a book or shelf that is now in the collection,
 * in place of any copy that it had; a bundle whose books and shelves now are; a file that could not be added, which
 * left nothing behind; or no file at all.
 */
const failedImportSchema = z.object({
    outcome: z.literal("failed"),
    /** The file's name, as the app that sent it gives it. */
    fileName: z.string(),
    /**
     * - `notBloomFile`: its name does not end in .bloompub, .bloomd, .bloomshelf or .bloombundle.
     * - `unreadableBook`: a book or shelf that cannot be read.
     * - `unreadableBundle`: a bundle that cannot be read, or that holds a book or shelf that cannot.
     * - `noSpace`: the device has no room for the bundle's books.
     */
    problem: z.enum(["notBloomFile", "unreadableBook", "unreadableBundle", "noSpace"]),
});
const fileImportSchema = z.discriminatedUnion("outcome", [
    z.object({ outcome: z.literal("added"), item: z.union([bookSchema, shelfSchema]) }),
    z.object({ outcome: z.literal("bundleAdded") }),
    failedImportSchema,
    z.object({ outcome: z.literal("none") }),
]);
export type FileImport = z.output<typeof fileImportSchema>;

/**
 * What became of a search for lost books (see `importLostBooks`): the user picked no folder, or the search ended. Then
 * `newest` is the book or shelf added that changed last, the one that the book list highlights, when any was added, and
 * `failed` holds a file that could not be added for each such file.
 */
const lostBooksSchema = z.discriminatedUnion("outcome", [
    z.object({ outcome: z.literal("cancelled") }),
    z.object({
        outcome: z.literal("searched"),
        newest: z.union([bookSchema, shelfSchema]).optional(),
        failed: z.array(failedImportSchema),
    }),
]);
export type LostBooks = z.output<typeof lostBooksSchema>;

/**
 * One line of the progress text of "Receive books via WiFi", as the existing Bloom Reader appends them. The frontend
 * puts each into words in the UI language.
 *
 * - `noWifi`: the phone is on no WiFi network and is not a hotspot, so it does not listen.
 * - `looking`: the phone listens for Bloom Editor's advertisements on the WiFi network `network`, the name that Android
 *   gives, or on the hotspot that the phone itself provides when `network` is null.
 * - `editorTooOld`, `readerTooOld`: a Bloom Editor offers a book over a version of the protocol that is too old or
 *   too new for this app. Each is reported once for each time the phone starts listening.
 * - `alreadyHave`: the phone has the version of the book that is offered. Reported once for each title.
 * - `requesting`: the phone asks the computer `sender` for the book, which is a new version of one that it has when
 *   `newVersion` is true.
 * - `downloading`: the book has started to arrive.
 * - `done`: the book is in the collection, in place of any copy that it had.
 * - `failed`: the book did not arrive whole, or it cannot be read, and the phone will ask for it again.
 */
const wifiProgressSchema = z.discriminatedUnion("step", [
    z.object({ step: z.literal("noWifi") }),
    z.object({ step: z.literal("looking"), network: z.string().nullable() }),
    z.object({ step: z.literal("editorTooOld") }),
    z.object({ step: z.literal("readerTooOld") }),
    z.object({ step: z.literal("alreadyHave"), title: z.string() }),
    z.object({
        step: z.literal("requesting"),
        title: z.string(),
        sender: z.string(),
        newVersion: z.boolean(),
    }),
    z.object({ step: z.literal("downloading") }),
    z.object({ step: z.literal("done"), item: z.union([bookSchema, shelfSchema]) }),
    z.object({ step: z.literal("failed") }),
]);
export type WifiProgress = z.output<typeof wifiProgressSchema>;

/** A URL that `openExternally` may open: http, https or mailto. */
const externalUrlSchema = z.string().refine((url) => {
    try {
        return ["http:", "https:", "mailto:"].includes(new URL(url).protocol);
    } catch {
        return false;
    }
}, "Only http, https and mailto links open outside the app.");

/**
 * Everything that the frontend (the book list in packages/web) and a backend (the native host in packages/mobile, the
 * mock backend, and later the desktop and browser backends) say to each other. The types of both sides come from these
 * schemas, and each side checks what arrives against them.
 *
 * - `methods`: requests from the frontend. Each request gets one response: its result, or an error.
 * - `backendEvents`: messages that a backend sends to the frontend unasked. No response.
 * - `frontendEvents`: messages that the frontend sends to a backend and needs no response to.
 *
 * A method with no params has `params: z.void()`, and one with no result has `result: z.void()`. A method may give
 * `timeoutMs`, for how long the client waits for its response instead of createClient's timeout.
 *
 * The frontend never sends or gets a file path. It names a book by the `id` that the backend gave it in the
 * collection, and the backend finds the book's file from that id.
 */
export const contract = {
    methods: {
        /** The books and shelves in the collection. */
        getBookCollection: {
            params: z.void(),
            result: bookCollectionSchema,
        },
        /**
         * The URL of a book's thumbnail, for an img element's src. It may be a data: URL, because a WebView on iOS may
         * read no file outside the folder of the page. A book without a thumbnail (see `hasThumbnail`) gets an error.
         */
        getThumbnail: {
            params: z.object({ bookId: z.string() }),
            result: z.object({ url: z.string() }),
        },
        /**
         * Unpacks a .bloompub (or .bloomd) and gives the URL of its HTML file, ready to pass to Bloom Player.
         * The URL may name a file such as "The Moon and the Cap.htm", encoded for a URL.
         * Unpacking a large book on a slow phone takes a while, so it waits longer than other methods.
         */
        openBook: {
            params: z.object({ bookId: z.string() }),
            result: z.object({ url: z.string() }),
            timeoutMs: 5 * 60_000,
        },
        /**
         * Leaves the book or the library and shows the book list. Bloom Library asks for this with its `go_home`
         * message, which the native host's script turns into this request.
         */
        showBookList: {
            params: z.void(),
            result: z.void(),
        },
        /**
         * The downloads that are running. The book list asks when it loads, because it loads again after a book is
         * read, and a download may have no more progress to report.
         */
        getDownloads: {
            params: z.void(),
            result: downloadsSchema,
        },
        /** Stops every download from Bloom Library that is running. Each sends `downloadCancelled`. */
        cancelDownloads: {
            params: z.void(),
            result: z.void(),
        },
        /**
         * Shows a short message on top of whatever is on the screen, as an Android toast does, so that it is seen even
         * when Bloom Library covers the book list. The frontend gives the text, already in the UI language.
         */
        showToast: {
            params: z.object({ message: z.string() }),
            result: z.void(),
        },
        /**
         * Deletes the book from the device: its file, and what the backend keeps of it. The book list hears of the
         * change through `collectionChanged`.
         */
        deleteBook: {
            params: z.object({ bookId: z.string() }),
            result: z.void(),
        },
        /**
         * Deletes the shelf from the device, with every book and shelf on it and on the shelves inside it, as the
         * existing Bloom Reader does. The book list hears of the change through `collectionChanged`.
         */
        deleteShelf: {
            params: z.object({ shelfId: z.string() }),
            result: z.void(),
        },
        /**
         * Tells the backend whether the book list has books selected, or shows a dialog of its own. While it does,
         * Android's Back button sends `endSelection`, which closes the dialog or else ends the selection, instead of
         * leaving the app.
         */
        setSelecting: {
            params: z.object({ selecting: z.boolean() }),
            result: z.void(),
        },
        /**
         * Tells the backend whether the navigation drawer, or a dialog that the drawer opened, is showing. While one is,
         * Android's Back button closes it (see `closeDrawer`) instead of leaving the app.
         */
        setDrawerOpen: {
            params: z.object({ open: z.boolean() }),
            result: z.void(),
        },
        /**
         * Tells the backend whether the book list shows a shelf. While it does, Android's Back button goes to the
         * shelf's parent (see `closeShelf`) instead of leaving the app.
         */
        setShelfOpen: {
            params: z.object({ open: z.boolean() }),
            result: z.void(),
        },
        /**
         * SPIKE (player frame): the book list opened a book in Bloom Player's frame (`reading` true, once the frame
         * has loaded) or closed it. While a book is open, Android's Back closes it (see `closeBook`), and Bloom Player
         * gets `toBloomPlayer` messages.
         */
        setReading: {
            params: z.object({ reading: z.boolean() }),
            result: z.void(),
        },
        /** SPIKE (player frame): a message that Bloom Player posted to the book list, which passes it on. */
        bloomPlayerMessage: {
            params: bloomPlayerMessageSchema,
            result: z.void(),
        },
        /** The app's version, such as "3.4.0", for the drawer's header and the About Bloom Reader dialog. */
        getAppVersion: {
            params: z.void(),
            result: z.object({ version: z.string() }),
        },
        /**
         * Opens a link outside the app: a web address in the device's browser, a mailto: address in its email app.
         * Other schemes are refused.
         */
        openExternally: {
            params: z.object({ url: externalUrlSchema }),
            result: z.void(),
        },
        /**
         * Adds the file that another app sent, such as a file manager or a chat app, if one is waiting (see
         * `fileReceived`), and gives what became of it. A file is added once, for the first request after it arrives.
         * The book list asks when it loads, because a file may arrive before the list is ready to show it. Unpacking a
         * large bundle on a slow phone takes a while.
         */
        importReceivedFile: {
            params: z.void(),
            result: fileImportSchema,
            timeoutMs: 5 * 60_000,
        },
        /**
         * Shows the system's file picker, as the drawer's "Open BloomPUB file" and "Open BloomBundle file" do, adds the
         * file that the user picks as `importReceivedFile` does, and gives what became of it, or `none` when the user
         * picks nothing. It waits for as long as the user may take to find the file.
         */
        openFileFromDevice: {
            params: z.void(),
            result: fileImportSchema,
            timeoutMs: 60 * 60_000,
        },
        /**
         * Starts receiving books from Bloom Editor over WiFi, for the screen that the drawer's "Receive books via WiFi"
         * opens. The backend reports each step with `wifiProgress`, adds each book that arrives to the collection, and
         * stops listening while the app is in the background, starting again when it returns.
         */
        startWifiReceive: {
            params: z.void(),
            result: z.void(),
        },
        /** Stops receiving books over WiFi, when the screen closes. */
        stopWifiReceive: {
            params: z.void(),
            result: z.void(),
        },
        /**
         * Sends the book's file through the system's share sheet, whose title is `dialogTitle`. It resolves once the
         * sheet is shown, without waiting for the user to choose.
         */
        shareBook: {
            params: z.object({ bookId: z.string(), dialogTitle: z.string() }),
            result: z.void(),
        },
        /**
         * Writes the books and shelves into one bundle (see packBundle) and sends it through the system's share sheet,
         * as the existing Bloom Reader shares a shelf or several items. It resolves once the sheet is shown, or with
         * `cancelled` when `cancelShareBundle` stopped it first. It rejects when the bundle cannot be written, and
         * leaves no bundle behind. Writing many large books on a slow phone takes a while. A client whose request
         * fails, a timeout included, sends `cancelShareBundle`, because a timeout does not stop the backend.
         */
        shareBundle: {
            params: z.object({
                bookIds: z.array(z.string()),
                shelfIds: z.array(z.string()),
                dialogTitle: z.string(),
            }),
            result: z.object({ cancelled: z.boolean() }),
            timeoutMs: 5 * 60_000,
        },
        /** Stops the bundle that `shareBundle` is writing, for the Cancel button of the dialog shown meanwhile. */
        cancelShareBundle: {
            params: z.void(),
            result: z.void(),
        },
        /**
         * Sends a copy of the app's own installed APK through the system's share sheet, as the drawer's "Share Bloom
         * Reader app" dialog does on Android. It rejects when the copy cannot be made.
         */
        shareApp: {
            params: z.object({ dialogTitle: z.string() }),
            result: z.void(),
        },
        /**
         * Sends the analytics events that wait to be sent, for the drawer's line "Attempting to send reading stats...".
         * When none wait, it sends the event "Check For Sending Events", as the existing Bloom Reader does, so that
         * `allSent` means that the analytics service was reached just now. `allSent` is false when it could not be
         * reached, such as when the device is offline; the events then wait for the next try. Many waiting events on a
         * slow network take a while to send.
         */
        sendReadingStats: {
            params: z.void(),
            result: z.object({ allSent: z.boolean() }),
            timeoutMs: 5 * 60_000,
        },
        /**
         * Opens an email app with a message to the Bloom team that has the app's error log attached and the app's
         * version and the device's details in its body, for the drawer's "Email error log". It rejects when the device
         * has no email app. It waits while the user writes the email.
         */
        emailErrorLog: {
            params: z.void(),
            result: z.void(),
            timeoutMs: 60 * 60_000,
        },
        /**
         * Whether the folder `Bloom` at the root of the phone's shared storage exists, which the existing Bloom Reader
         * kept books in and which Bloom Editor copies books into over USB, and whether the app may read it, because the
         * user chose it in the folder picker. A backend without such a folder says that it does not exist.
         */
        getOldBloomFolder: {
            params: z.void(),
            result: z.object({ exists: z.boolean(), hasAccess: z.boolean() }),
        },
        /**
         * Whether the book list offers, as it starts, to import the books in the `Bloom` folder: true once, on the
         * app's first run, when that folder exists and the app may not read it yet.
         */
        takeFirstRunOffer: {
            params: z.void(),
            result: z.object({ offer: z.boolean() }),
        },
        /**
         * Adds the books and shelves in a folder and its subfolders to the collection, skipping those that it has at
         * least as new, and leaves the files where they are. With `pickFolder`, it first shows the system's folder
         * picker, open at the `Bloom` folder, and searches the folder that the user picks, which may be on an SD card
         * or a USB drive; the app may read the `Bloom` folder from then on when the user picks it. Without, it
         * searches the `Bloom` folder, which the app must already be allowed to read. It waits for as long as the user
         * may take to pick, and for many books to be added.
         */
        importLostBooks: {
            params: z.object({ pickFolder: z.boolean() }),
            result: lostBooksSchema,
            timeoutMs: 60 * 60_000,
        },
        /**
         * The newest of the books that were added as the app started or came back to the front, because they had
         * arrived in the `Bloom` folder, such as from Bloom Editor over USB (see `oldBloomFolderBooksAdded`), if the
         * book list has not taken it yet. It is given once. The book list asks when it loads, because the books may
         * arrive while it is not showing.
         */
        takeArrivedBook: {
            params: z.void(),
            result: fileImportSchema,
        },
        /** Sends text, such as a link to the app's store page, through the system's share sheet. */
        shareText: {
            params: z.object({
                text: z.string(),
                subject: z.string(),
                dialogTitle: z.string(),
            }),
            result: z.void(),
        },
    },
    /**
     * Each download event carries `downloads`, the downloads still running after it, which is all that the progress
     * bar shows. A backend sends `downloadProgress` as bytes arrive and then one of the other three for each download.
     */
    backendEvents: {
        collectionChanged: bookCollectionSchema,
        downloadProgress: z.object({ downloads: downloadsSchema }),
        /**
         * The book, or the shelf, is in the collection, as a new item or in place of the copy that it had. Bloom
         * Library can deliver a .bloomshelf file as well as books.
         */
        downloadDone: z.object({
            item: z.union([bookSchema, shelfSchema]),
            downloads: downloadsSchema,
        }),
        /** The download failed and left no file behind. */
        downloadFailed: z.object({ downloads: downloadsSchema }),
        /** The download was cancelled and left no file behind. */
        downloadCancelled: z.object({ downloads: downloadsSchema }),
        /**
         * Android's Back button was pressed while the book list had books selected or showed a dialog of its own: the
         * list closes the dialog, or else clears the selection.
         */
        endSelection: z.object({}),
        /**
         * Android's Back button was pressed while the navigation drawer or one of its dialogs was showing: the dialog
         * closes, or else the drawer.
         */
        closeDrawer: z.object({}),
        /**
         * Android's Back button was pressed while the book list showed a shelf, with no selection, drawer or dialog
         * that Back closes first: the list shows the shelf's parent, the shelf it is in or the top level.
         */
        closeShelf: z.object({}),
        /** Another app sent a file while the book list was loaded: the list asks for it with `importReceivedFile`. */
        fileReceived: z.object({}),
        /** A step in receiving books over WiFi (see `startWifiReceive`). */
        wifiProgress: wifiProgressSchema,
        /**
         * As the app started or came back to the front, it added the books that had arrived in the `Bloom` folder,
         * such as from Bloom Editor over USB: a loaded book list asks for the newest with `takeArrivedBook`.
         */
        oldBloomFolderBooksAdded: z.object({}),
        /** SPIKE (player frame): Android's Back button was pressed while a book was open: the book list closes it. */
        closeBook: z.object({}),
        /** SPIKE (player frame): a message for Bloom Player, as JSON, which the book list posts into its frame. */
        toBloomPlayer: z.object({ message: z.string() }),
    },
    frontendEvents: {
        /**
         * A line that the page logged, for the backend's log. The bridge script in the native host sends these, and an
         * error that the page did not catch as a line at the level "error". A backend writes the lines at that level
         * to its error log.
         */
        consoleLog: z.object({
            logLevel: z.string(),
            message: z.unknown(),
            optionalParams: z.array(z.unknown()).optional(),
        }),
    },
} as const;

export type Contract = typeof contract;
export type MethodName = keyof Contract["methods"];
export type MethodParams<M extends MethodName> = z.input<
    Contract["methods"][M]["params"]
>;
export type MethodResult<M extends MethodName> = z.output<
    Contract["methods"][M]["result"]
>;
export type BackendEventName = keyof Contract["backendEvents"];
export type BackendEventParams<E extends BackendEventName> = z.output<
    Contract["backendEvents"][E]
>;
export type FrontendEventName = keyof Contract["frontendEvents"];
export type FrontendEventParams<E extends FrontendEventName> = z.output<
    Contract["frontendEvents"][E]
>;

/** What a backend implements: one async function per method, which takes the checked params. */
export type Handlers = {
    [M in MethodName]: (
        params: z.output<Contract["methods"][M]["params"]>
    ) => Promise<MethodResult<M>> | MethodResult<M>;
};

/** What a backend does with the frontend's events. An event without a handler is logged. */
export type FrontendEventHandlers = {
    [E in FrontendEventName]?: (params: FrontendEventParams<E>) => void;
};

/**
 * Whether a name from a message is in one part of the contract. It uses Object.hasOwn, because the name may be one of
 * Object's own, such as "constructor".
 */
export function isNameIn<T extends object>(
    part: T,
    name: string
): name is keyof T & string {
    return Object.hasOwn(part, name);
}

/** How long the client waits for a method's response, when the method says. */
export function methodTimeoutMs(method: MethodName): number | undefined {
    const definition = contract.methods[method];
    return "timeoutMs" in definition ? definition.timeoutMs : undefined;
}
