import { z } from "zod";
import { bookCollectionSchema } from "../models/BookCollection";
import { bookSchema, shelfSchema } from "../models/BookOrShelf";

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
 * A change in the downloads from Bloom Library: one started, made progress or ended. `downloads` is the downloads still
 * running, which is all that the progress bar shows. A download that ended by putting its book, or its shelf, in the
 * collection (as a new item or in place of the copy that it had) gives it as `added`. One that failed, and left no file
 * behind, has `failed`. One that was cancelled, and left no file behind, has neither.
 */
const downloadChangeSchema = z.object({
    downloads: downloadsSchema,
    added: z.union([bookSchema, shelfSchema]).optional(),
    failed: z.literal(true).optional(),
});
export type DownloadChange = z.output<typeof downloadChangeSchema>;

/**
 * The names, each ending in `-BAD`, that a bundle's books and shelves that cannot be read were given in the books
 * folder, as the existing Bloom Reader renames them. They are not in the collection.
 */
const renamedSchema = z.array(z.string()).optional();
/**
 * What became of a file that another app sent or that the user picked: a book or shelf that is now in the collection,
 * in place of any copy that it had, and that the book list opens at once when `open` is there; a bundle whose books and
 * shelves now are, but for those that cannot be read; a book that the book list opens though it is not in the
 * collection, such as a `.bloomSource` file on the desktop, by the id that `openBook` takes; a file that could not be
 * added, which left nothing behind, but for a bundle's items that were added before it failed; or no file at all.
 */
const failedImportSchema = z.object({
    outcome: z.literal("failed"),
    /** The file's name, as the app that sent it gives it. */
    fileName: z.string(),
    /**
     * - `notBloomFile`: its name does not end in .bloompub, .bloomd, .bloomshelf or .bloombundle, or in another
     *   extension that the backend opens.
     * - `unreadableBook`: a book or shelf that cannot be read.
     * - `unreadableBundle`: a bundle that cannot be read, or that holds no books or shelves.
     * - `noSpace`: the device has no room for the bundle's books.
     */
    problem: z.enum(["notBloomFile", "unreadableBook", "unreadableBundle", "noSpace"]),
    renamed: renamedSchema,
});
const arrivalSchema = z.discriminatedUnion("outcome", [
    z.object({
        outcome: z.literal("added"),
        item: z.union([bookSchema, shelfSchema]),
        open: z.literal(true).optional(),
    }),
    z.object({ outcome: z.literal("opened"), bookId: z.string() }),
    z.object({ outcome: z.literal("bundleAdded"), renamed: renamedSchema }),
    failedImportSchema,
]);
const fileImportSchema = z.union([arrivalSchema, z.object({ outcome: z.literal("none") })]);
export type FileImport = z.output<typeof fileImportSchema>;
/** A file that arrived without the book list asking for it (see `takeArrivals`), and what became of it. */
export type Arrival = z.output<typeof arrivalSchema>;

/** The properties of an analytics event, as Bloom Player gives them. */
const eventParamsSchema = z.record(z.string(), z.unknown());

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

/** The analytics' project and device (see `getStatsId`). Both have text, without space at either end. */
const statsIdSchema = z.object({
    project: z.string().trim().min(1),
    device: z.string().trim().min(1),
});
export type StatsId = z.output<typeof statsIdSchema>;

/** A URL that `openExternally` may open: http, https or mailto. */
const externalUrlSchema = z.string().refine((url) => {
    try {
        return ["http:", "https:", "mailto:"].includes(new URL(url).protocol);
    } catch {
        return false;
    }
}, "Only http, https and mailto links open outside the app.");

/**
 * The features that a backend may lack, each of which the book list or its navigation drawer offers only when its
 * backend has it:
 * - `receiveOverWifi`: "Receive books via WiFi" (`startWifiReceive`).
 * - `receiveOverUsb`: "Receive books via USB", into the `Bloom` folder (`getOldBloomFolder`, `importLostBooks`).
 * - `shareApp`: "Share Bloom Reader app", which sends the app's installer (`shareApp`) and its store page.
 * - `findLostBooks`: "Find lost books" (`importLostBooks`).
 * - `readingStats`: the analytics, and with them the line "Attempting to send reading stats..." (`sendReadingStats`)
 *   and the Stats ID's line and dialog (`getStatsId`, `setStatsId`).
 * - `shareBooks`: Share, for the books and shelves that are selected in the book list (`shareBook`, `shareBundle`).
 * - `emailErrorLog`: "Email error log" (`emailErrorLog`).
 * - `checkLocationAnalytics`: "Check Location Analytics" (`checkLocationAnalytics`), which the existing Bloom Reader
 *   has only in its debug builds and alpha flavor: in the builds whose analytics go to the test source.
 */
export const appFeatureSchema = z.enum([
    "receiveOverWifi",
    "receiveOverUsb",
    "shareApp",
    "findLostBooks",
    "readingStats",
    "shareBooks",
    "emailErrorLog",
    "checkLocationAnalytics",
]);
export type AppFeature = z.output<typeof appFeatureSchema>;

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
         * The URL of a book's thumbnail, for an img element's src. A book without a thumbnail (see
         * `hasThumbnail`) gets an error.
         */
        getThumbnail: {
            params: z.object({ bookId: z.string() }),
            result: z.object({ url: z.string() }),
        },
        /**
         * Opens a .bloompub (or .bloomd) and gives the URL of its HTML file, ready to pass to Bloom Player.
         * The URL may name a file such as "The Moon and the Cap.htm", encoded for a URL. The book's reading time starts
         * (see `bookClosed`). A book on an SD card is unzipped whole, which takes a while for a large one on a slow phone, so
         * it waits longer than other methods.
         * `shelfIds` are the shelves open under the book, from the top level down, which `takeBookToReopen` gives back.
         * `inWindow` says that the app is in a window on a desktop, where Bloom Player's app bar shows from the start and
         * has a full-screen button.
         */
        openBook: {
            params: z.object({ bookId: z.string(), shelfIds: z.array(z.string()) }),
            result: z.object({ url: z.string(), inWindow: z.literal(true).optional() }),
            timeoutMs: 5 * 60_000,
        },
        /**
         * The book to open at its first page as the book list appears, over the shelves that were open under it: the one
         * that was open when Android ended the app's process in the background, as the existing Bloom Reader comes back
         * to its open book then, or when the WebView's page process ended. Null on a fresh start, on the backends that do
         * not do this, and for a book whose file is gone. The backend answers with a book only once for each such end.
         */
        takeBookToReopen: {
            params: z.void(),
            result: z.object({ bookId: z.string().nullable(), shelfIds: z.array(z.string()) }),
        },
        /**
         * Opens Bloom Library over the book list, for "Get more books". The backend chooses its address, since which
         * site a build uses is the backend's to know.
         */
        openLibrary: {
            params: z.void(),
            result: z.void(),
        },
        /**
         * Closes Bloom Library, which covers the book list. Bloom Library asks for this with its `go_home` message,
         * which the native host's script turns into this request.
         */
        showBookList: {
            params: z.void(),
            result: z.void(),
        },
        /** Stops every download from Bloom Library that is running. Each sends `downloadsChanged` as it stops. */
        cancelDownloads: {
            params: z.void(),
            result: z.void(),
        },
        /**
         * Gives each download that ended since the book list last asked, oldest first, as the downloads were when it
         * ended, and then the downloads as they are. The backend keeps each download that ended until the book list
         * takes it, such as one that ran on while the app was not running, so the book list asks as it starts and at
         * each `downloadsEnded`. What it gives is gone from the backend, so a page that goes before it shows it loses
         * the notice; the book stays in the collection.
         */
        takeDownloads: {
            params: z.void(),
            result: z.array(downloadChangeSchema),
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
         * Tells the backend whether the book list shows something that Android's Back button closes: a book, a dialog,
         * the navigation drawer, a selection or a shelf. While it does, Back sends `backPressed` instead of leaving the
         * app.
         */
        setHandlesBack: {
            params: z.object({ handles: z.boolean() }),
            result: z.void(),
        },
        /**
         * The app's version, such as "3.4.0", for the drawer's header and the About Bloom Reader dialog; the features
         * that the backend has (see `appFeatureSchema`); and the address of the app's page in its store, which "Share
         * Bloom Reader app" sends, when it has one.
         */
        getAppVersion: {
            params: z.void(),
            result: z.object({
                version: z.string(),
                features: z.array(appFeatureSchema),
                storeUrl: z.string().optional(),
            }),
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
         * What became of the files that arrived since the book list last asked, oldest first, each given once (see
         * `arrivalsWaiting`): a file that another app sent, such as a file manager or a chat app, which the backend
         * adds as it arrives, and the newest of the books that were added as the app started or came back to the
         * front, because they had arrived in the `Bloom` folder, such as from Bloom Editor over USB. The book list asks
         * as it starts too, because a file may arrive before it is ready to hear of it.
         */
        takeArrivals: {
            params: z.void(),
            result: z.array(arrivalSchema),
        },
        /**
         * Shows the system's file picker, as the drawer's "Open BloomPUB file" and "Open BloomBundle file" do, adds the
         * file that the user picks as a file that another app sent is added, and gives what became of it, or `none`
         * when the user picks nothing. It waits for as long as the user may take to find the file.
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
         * kept books in and which Bloom Editor copies books into over USB, and whether the app may read it: with the
         * storage permission (see `requestOldBloomFolderPermission`), or because the user chose it in the folder
         * picker. A backend without such a folder says that it does not exist. While the folder exists and the app may
         * not read it, the book list shows the existing Bloom Reader's "Check for Lost Books" row. `chosenInPicker` says
         * whether the user chose it in the folder picker, which "Find lost books" needs before it searches the folder
         * without the picker, as in the existing Bloom Reader.
         */
        getOldBloomFolder: {
            params: z.void(),
            result: z.object({ exists: z.boolean(), hasAccess: z.boolean(), chosenInPicker: z.boolean() }),
        },
        /**
         * On Android 10 and earlier, asks the user for the storage permission that lets the app read the `Bloom`
         * folder directly, as the existing Bloom Reader asks before it falls back to the folder picker, and says
         * whether it was granted. Where no such permission is granted, as on Android 11 and later, it says `false`
         * without asking, and the book list asks for the folder in the folder picker instead.
         */
        requestOldBloomFolderPermission: {
            params: z.void(),
            result: z.object({ granted: z.boolean() }),
            timeoutMs: 60 * 60_000,
        },
        /**
         * Whether the book list asks for the `Bloom` folder as it starts, so that the backend can read `deviceId.json`:
         * `statsId` when the app may not read the folder and the file is there, as the existing Bloom Reader asks at
         * each start; otherwise `none`. A backend without such a folder says `none`.
         */
        getStartFolderRequest: {
            params: z.void(),
            result: z.object({ request: z.enum(["statsId", "none"]) }),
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
        /** Sends an analytics event now, for Bloom Player's `sendAnalytics`. A backend without analytics ignores it. */
        trackEvent: {
            params: z.object({ event: z.string(), params: eventParamsSchema }),
            result: z.void(),
        },
        /**
         * Keeps the open book's reading progress ("Pages Read"), for Bloom Player's `updateBookProgressReport`, in place
         * of the one before, to send when the book closes (see `bookClosed`).
         */
        updateReadingReport: {
            params: z.object({ event: z.string(), params: eventParamsSchema }),
            result: z.void(),
        },
        /**
         * The book that `openBook` opened is no longer shown, so its zip closes, and the files extracted from it are
         * deleted. Its reading progress, if Bloom Player reported any,
         * goes now, with the time that the book was open while the app was in front, as the existing Bloom Reader sends
         * it when its reader screen closes.
         */
        bookClosed: {
            params: z.void(),
            result: z.void(),
        },
        /**
         * Hides the on-screen keyboard, for Bloom Library's `close_keyboard` message, which the native host's script
         * turns into this request, as the existing Bloom Reader hides it. A backend without an on-screen keyboard
         * ignores it.
         */
        closeKeyboard: {
            params: z.void(),
            result: z.void(),
        },
        /**
         * Locks the screen's orientation for the open book, for Bloom Player's `reportBookProperties`, as the existing
         * Bloom Reader does: a book that cannot rotate stays in its own orientation, landscape or portrait, turning only
         * between that orientation and its reverse; one that can rotate follows the device. The lock ends when the book
         * closes (see `bookClosed`). A backend whose screen does not rotate ignores it.
         */
        setBookOrientation: {
            params: z.object({ canRotate: z.boolean(), landscape: z.boolean() }),
            result: z.void(),
        },
        /**
         * Shows or hides the device's navigation bar while a book is open, for Bloom Player's `showNavBar` and
         * `hideNavBar`, as the existing Bloom Reader does. The status bar stays hidden while a book is open, and both
         * bars show again when it closes (see `bookClosed`). The choice carries over to the next book that opens while
         * the app runs. A backend without system bars ignores it.
         */
        setNavBarShowing: {
            params: z.object({ showing: z.boolean() }),
            result: z.void(),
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

        /**
         * Tells the backend whether the book list's download strip shows: the progress of the downloads from Bloom
         * Library, the bar that says that they are complete, or a download's message. While it does, Bloom Library
         * stops short of the bottom of the screen, so that the strip shows below it.
         */
        setDownloadStripShown: {
            params: z.object({ shown: z.boolean() }),
            result: z.void(),
        },

        /**
         * Whether the book list shows the existing Bloom Reader's "Show Books on SD Card" row: true when a removable SD
         * card has a folder "BloomExternal" at its root that the app may not read yet. A backend without SD cards says
         * false.
         */
        getSdCardOffer: {
            params: z.void(),
            result: z.object({ offer: z.boolean() }),
        },
        /**
         * The row's tap, after its dialog: shows the system's folder picker at the card's "BloomExternal" folder, and,
         * once the user has chosen it, lists the books in it, which stay where they are. Gives whether the row still
         * shows, which it does when the user chose no folder or another one. Waits for the user.
         */
        showBooksOnSdCard: {
            params: z.void(),
            result: z.object({ offer: z.boolean() }),
            timeoutMs: 60 * 60_000,
        },

        // ---- Analytics: the Stats ID and the location ----

        /**
         * The project and device that analytics events name, the existing Bloom Reader's "Stats ID", for the drawer's
         * line "Stats ID: <device> (<project>)" and its dialog, or null when there is none. Until one is stored, the
         * backend looks for `deviceId.json` in the `Bloom` folder each time, and stores the one it finds, with a toast.
         */
        getStatsId: {
            params: z.void(),
            result: z.object({ statsId: statsIdSchema.nullable() }),
        },
        /**
         * Stores the Stats ID that the user typed in its dialog, shows the existing Bloom Reader's toast "Device
         * Metadata Loaded", and names it in this and every later analytics event. It cannot be cleared.
         */
        setStatsId: {
            params: statsIdSchema,
            result: z.void(),
        },
        /**
         * The drawer's "Check Location Analytics": the backend shows the location that analytics events carry, or asks
         * for the location permission, or opens the location settings, as the existing Bloom Reader does.
         */
        checkLocationAnalytics: {
            params: z.void(),
            result: z.void(),
            timeoutMs: 60 * 60_000,
        },
    },
    backendEvents: {
        collectionChanged: bookCollectionSchema,
        /**
         * The downloads from Bloom Library that are running changed: one started, made progress or was cancelled. A
         * download that ended with its book added, or that failed, waits for `takeDownloads` instead.
         */
        downloadsChanged: z.object({ downloads: downloadsSchema }),
        /** A download from Bloom Library ended with its book added, or failed (see `takeDownloads`). */
        downloadsEnded: z.object({}),
        /**
         * Android's Back button was pressed while the book list said that it handles Back (see `setHandlesBack`): the
         * list closes the newest of its book, dialogs, drawer, selection and shelf.
         */
        backPressed: z.object({}),
        /** A file arrived (see `takeArrivals`): the book list takes it, and shows it once no book is open. */
        arrivalsWaiting: z.object({}),
        /**
         * Another app sent a file. As in the existing Bloom Reader, the book list comes to the front to show it, so it
         * closes the book that it shows, if any.
         */
        closeBook: z.object({}),
        /**
         * The app came to the front (`active`) or left it, as the existing Bloom Reader's `onResume` and `onPause`
         * report: also when another app's window in split screen, or a system dialog, takes the front. The open book
         * pauses while the app is not active.
         */
        appActive: z.object({ active: z.boolean() }),
        /** A step in receiving books over WiFi (see `startWifiReceive`). */
        wifiProgress: wifiProgressSchema,

        /**
         * A short message from the backend, which the frontend shows as it shows its own, where the existing Bloom
         * Reader shows a toast: the Stats ID's toasts, and the message for an error in one of the open book's
         * activities. The text is already in the UI language, or in English where the existing Bloom Reader's is.
         */
        showMessage: z.object({ text: z.string() }),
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
