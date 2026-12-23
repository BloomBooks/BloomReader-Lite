import { Handlers, noDownloads } from "./contract";

/**
 * The answers of a backend without a feature, for the methods whose feature a backend may lack: it has nothing, does
 * nothing, and says so where the contract has a way to. A backend spreads these before its own handlers, so that it
 * writes only the ones for the features that it has.
 */
export const noFeatureHandlers = {
    // No downloads from Bloom Library.
    cancelDownloads: () => {},
    takeDownloads: () => [{ downloads: noDownloads }],
    // No Back button, no library over the book list, and no on-screen keyboard.
    setHandlesBack: () => {},
    setDownloadStripShown: () => {},
    closeKeyboard: () => {},
    // No files from other apps, and no file picker.
    takeArrivals: () => [],
    openFileFromDevice: () => ({ outcome: "none" }),
    // No receiving over WiFi.
    startWifiReceive: () => {},
    stopWifiReceive: () => {},
    // No installer of the app to share.
    shareApp: () => {},
    // No sharing of books and shelves, and no error log to email.
    shareBook: () => {},
    shareBundle: () => ({ cancelled: true }),
    cancelShareBundle: () => {},
    shareText: () => {},
    emailErrorLog: () => {},
    // No `Bloom` folder, no folder picker and no SD card.
    getOldBloomFolder: () => ({ exists: false, hasAccess: false, chosenInPicker: false }),
    requestOldBloomFolderPermission: () => ({ granted: false }),
    getStartFolderRequest: () => ({ request: "none" }),
    importLostBooks: () => ({ outcome: "cancelled" }),
    getSdCardOffer: () => ({ offer: false }),
    showBooksOnSdCard: () => ({ offer: false }),
    // No end of the page or the process that leaves a book to open again.
    takeBookToReopen: () => ({ bookId: null, shelfIds: [] }),
    // A screen that does not rotate and has no system bars.
    setBookOrientation: () => {},
    setNavBarShowing: () => {},
    // No analytics, so no event waits to be sent.
    trackEvent: () => {},
    updateReadingReport: () => {},
    bookClosed: () => {},
    sendReadingStats: () => ({ allSent: true }),
    getStatsId: () => ({ statsId: null }),
    setStatsId: () => {},
    checkLocationAnalytics: () => {},
} satisfies Partial<Handlers>;
