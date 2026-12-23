// The Electron main process: it starts the app, makes its window, and joins the window's page to the backend.

import { createErrorLog, errorWithStack } from "bloom-reader-shared/backend/errorLog";
import { sendEvent } from "bloom-reader-shared/bridge/server";
import { Listeners, type Transport } from "bloom-reader-shared/bridge/transport";
import type { RemovableKeyValueStorage } from "bloom-reader-shared/util/keyValueStorage";
import { app, BrowserWindow, dialog, type IpcMainEvent, protocol, screen, session, shell, type WebContents } from "electron";
import Store from "electron-store";
import fs from "node:fs";
import path from "node:path";
import strings from "../../web/src/l10n/strings.en.json";
import { APP_ORIGIN, createSchemeHandler, mayNavigate, mayRequest, SCHEME, schemePrivileges } from "./appScheme";
import { type Backend, createBackend } from "./backend";
import { createOpenBook } from "./openBook";
import { allowOnlyFullScreen, createLibrary, librarySession } from "./library";
import { appCommandAction, filesInArguments, isWebsite, keyAction, type WindowAction } from "./navigation";
import {
    describeMonitorSetting,
    monitorVariable,
    opensOffEveryMonitor,
    type Rectangle,
    type Size,
    restoredWindow,
    windowBounds,
    type WindowState,
} from "./windowPlacement";

// Switches that BloomDesktop also takes. --automation, for a run that the developer is not driving by hand, lets
// BLOOM_AUTOMATION_MONITOR choose where the window goes (windowPlacement.ts). --dont-disturb shows the window without
// taking the keyboard focus from whatever the developer is doing.
const automation = app.commandLine.hasSwitch("automation");
const dontDisturb = app.commandLine.hasSwitch("dont-disturb");
const monitorSetting = automation ? process.env[monitorVariable] : undefined;
// Chromium stops painting a window that no monitor shows, so a window off every monitor needs that check turned off.
if (opensOffEveryMonitor(monitorSetting)) {
    app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");
}
const windowSize = { width: 1000, height: 750 };
const WINDOW_KEY = "bloomreader.window";

// The books may be large, so everything goes in the user's local folder, not in Electron's choice, the roaming one, which
// some networks copy at each sign-in. With --automation, --data-folder=<path> gives a run a folder of its own. The lock
// that allows one app at a time belongs to this folder, so the folder must be set first.
const dataFolder =
    (automation && app.commandLine.getSwitchValue("data-folder")) ||
    path.join(process.env.LOCALAPPDATA ?? app.getPath("appData"), app.isPackaged ? app.getName() : `${app.getName()} Dev`);
app.setPath("userData", dataFolder);

// In the packaged app, electron-builder.json5 puts these in the resources folder.
const resource = (inPackage: string, inRepo: string) =>
    app.isPackaged
        ? path.join(process.resourcesPath, inPackage)
        : path.join(import.meta.dirname, "..", "..", inRepo);
const assets = path.join(import.meta.dirname, "..", "assets");
// Chromium has folders of its own beside these, such as Cache.
const dataFolders = {
    books: path.join(dataFolder, "Books"),
    thumbnails: path.join(dataFolder, "Thumbnails"),
    openBooks: path.join(dataFolder, "OpenBooks"),
    temp: path.join(dataFolder, "BooksTemp"),
};

const errorLogPath = path.join(dataFolder, "bloomreader-errors.log");
const { writeToErrorLog, logError } = createErrorLog({
    size: () => fs.statSync(errorLogPath, { throwIfNoEntry: false })?.size,
    read: () => fs.readFileSync(errorLogPath, "utf8"),
    write: (text) => fs.writeFileSync(errorLogPath, text),
    append: (text) => fs.appendFileSync(errorLogPath, text),
});
// The app goes on after an error that nothing caught, as a page does. Electron would otherwise show a dialog with its stack.
process.on("uncaughtException", (e) => logError(`Uncaught error: ${errorWithStack(e)}`));
process.on("unhandledRejection", (e) => logError(`Unhandled promise rejection: ${errorWithStack(e)}`));

function createStorage() {
    const store = new Store<Record<string, string>>({
        // A settings file that is damaged starts afresh: the books folder is what holds the books.
        clearInvalidConfig: true,
        accessPropertiesByDotNotation: false,
        // The book list is in it, so reading the file for each value would take longer with each book.
        cache: true,
    });
    const storage: RemovableKeyValueStorage = {
        getItem: async (key) => store.get(key) ?? null,
        setItem: async (key, value) => store.set(key, value),
        removeItem: async (key) => store.delete(key),
    };
    return { store, storage };
}

/**
 * Gives a window exactly these bounds. On a monitor with a scale such as 125%, Electron makes a window a few pixels
 * larger than it is asked to, so a window that opens where it was left would grow at each start.
 */
function placeWindow(window: BrowserWindow, bounds: Size & Partial<Rectangle>) {
    window.setBounds(bounds);
    const { width, height } = window.getBounds();
    window.setBounds({ ...bounds, width: 2 * bounds.width - width, height: 2 * bounds.height - height });
}

function createWindow(store: Store<Record<string, string>>) {
    const displays = screen.getAllDisplays();
    if (automation) console.log(describeMonitorSetting(monitorSetting, displays));
    const restored = automation ? undefined : restoredWindow(store.get(WINDOW_KEY) ?? null, displays);
    const bounds = restored?.bounds ?? windowBounds(monitorSetting, displays, screen.getPrimaryDisplay(), windowSize);
    const window = new BrowserWindow({
        ...bounds,
        show: false,
        // Apart from the preload and autoplayPolicy, these are Electron's defaults, stated so that a change to them
        // shows in a review.
        webPreferences: {
            preload: path.join(import.meta.dirname, "preload.cjs"),
            contextIsolation: true,
            sandbox: true,
            nodeIntegration: false,
            webSecurity: true,
            // A talking book starts to read when it opens, and music plays from page to page.
            autoplayPolicy: "no-user-gesture-required",
        },
    });
    placeWindow(window, bounds);
    window.once("ready-to-show", () => {
        if (restored?.maximized) window.maximize();
        else if (dontDisturb) window.showInactive();
        else window.show();
    });
    window.on("close", () => {
        const state: WindowState = { bounds: window.getNormalBounds(), maximized: window.isMaximized() };
        if (!automation) store.set(WINDOW_KEY, JSON.stringify(state));
    });
    window.removeMenu();
    return window;
}

/** Joins the backend to the window's page. Only the book list's own page is heard, not a frame in it. */
function windowTransport(window: BrowserWindow): Transport {
    const listeners = new Listeners();
    window.webContents.ipc.on("bridge-message", (event, message) => {
        if (isFromApp(window, event) && typeof message === "string") listeners.deliver(message);
    });
    return {
        send: (message) => {
            if (!window.isDestroyed()) window.webContents.send("bridge-message", message);
        },
        onMessage: (callback) => listeners.add(callback),
    };
}

function isFromApp(window: BrowserWindow, { senderFrame }: IpcMainEvent): boolean {
    return senderFrame === window.webContents.mainFrame && senderFrame.origin === APP_ORIGIN;
}

/** Keeps the window's pages to the app's own files. A link to a website, as in a book, goes to the user's browser. */
function keepPagesInApp(window: BrowserWindow) {
    const { webContents } = window;
    webContents.setWindowOpenHandler(({ url }) => {
        if (isWebsite(url)) void shell.openExternal(url);
        return { action: "deny" };
    });
    webContents.on("will-frame-navigate", (event) => {
        if (isWebsite(event.url)) void shell.openExternal(event.url);
        const { isMainFrame, initiator } = event;
        const askedByApp = initiator?.origin === APP_ORIGIN;
        if (!mayNavigate(event.url, { isMainFrame, askedByApp })) event.preventDefault();
    });
    const { defaultSession } = session;
    defaultSession.webRequest.onBeforeRequest(({ url, resourceType, frame }, answer) => {
        const forPage = resourceType === "mainFrame" || resourceType === "subFrame";
        answer({ cancel: !mayRequest(url, { forPage, origin: frame?.origin }) });
    });
    // Bloom Player's full-screen button is all that the app's pages need.
    allowOnlyFullScreen(defaultSession);
    defaultSession.on("will-download", (event) => event.preventDefault());
}

function reportPageErrors(window: BrowserWindow) {
    const { webContents } = window;
    webContents.on("console-message", ({ level, message, sourceId, lineNumber }) => {
        // Books that Bloom made have an `onerror` that only its editor needs, and the page policy stops it (appScheme.ts).
        if (message.startsWith("Executing inline event handler violates")) return;
        if (level === "error") writeToErrorLog(`[WEBVIEW] ${message} (${sourceId}:${lineNumber})`);
    });
    let lastCrash = 0;
    webContents.on("render-process-gone", (_event, { reason }) => {
        logError(`The page's process ended: ${reason}`);
        // The book list comes back, unless it is what crashes.
        const now = Date.now();
        if (reason !== "clean-exit" && now - lastCrash > 10_000) webContents.reload();
        lastCrash = now;
    });
}

async function startApp(filesToOpen: string[]) {
    const { store, storage } = createStorage();
    const window = createWindow(store);
    let pageHandlesBack = false;
    const transport = windowTransport(window);

    const act = (action: WindowAction, event: { preventDefault(): void }) => {
        if (action === "leave-full-screen") {
            // Chromium leaves the full screen that Bloom Player's button started by itself.
            if (!window.isFullScreen() || pageIsFullScreen) return;
            window.setFullScreen(false);
        } else if (action === "toggle-full-screen") {
            if (pageIsFullScreen) void window.webContents.executeJavaScript("document.exitFullscreen()");
            else window.setFullScreen(!window.isFullScreen());
        } else if (action === "open-files") {
            backend
                .chooseAndOpenFiles()
                .catch((e) => logError(`Could not open a file: ${errorWithStack(e)}`));
        } else if (library.isOpen()) {
            if (action === "home") library.close();
            else library.goBack();
        } else if (action === "back" && pageHandlesBack) sendEvent(transport, "backPressed", {});
        else return;
        event.preventDefault();
    };
    let pageIsFullScreen = false;
    window.on("enter-html-full-screen", () => (pageIsFullScreen = true));
    window.on("leave-html-full-screen", () => (pageIsFullScreen = false));
    /** Follows the keys pressed in a page of the window, and the files dropped on it. */
    const watchPage = (contents: WebContents) => {
        contents.on("before-input-event", (event, input) => {
            const action = keyAction(input);
            if (action && !input.isAutoRepeat) act(action, event);
        });
        contents.ipc.on("open-files", ({ senderFrame }, filePaths: string[]) => {
            if (senderFrame === contents.mainFrame) void backend.openFiles(filePaths);
        });
    };
    watchPage(window.webContents);
    window.on("app-command", (event, command) => {
        const action = appCommandAction(command);
        if (action) act(action, event);
    });

    const library = createLibrary(window, watchPage);
    const chooseFiles = async () => {
        const { filePaths } = await dialog.showOpenDialog(window, {
            properties: ["openFile", "multiSelections"],
            filters: [
                {
                    name: "Bloom",
                    extensions: ["bloompub", "bloomd", "bloombundle", "bloomshelf", "bloom", "bloomSource"],
                },
                { name: "*.*", extensions: ["*"] },
            ],
        });
        return filePaths;
    };
    const openBook = createOpenBook();
    const backend: Backend = createBackend(dataFolders, {
        transport,
        openBook,
        storage,
        appVersion: app.getVersion(),
        logError,
        openLibrary: library.open,
        closeLibrary: library.close,
        setDownloadStripShown: library.setDownloadStripShown,
        setHandlesBack: (handles) => (pageHandlesBack = handles),
        chooseFiles,
        openExternally: (url) => shell.openExternal(url),
    });
    const site = librarySession();
    allowOnlyFullScreen(site);
    site.on("will-download", (_event, item, contents) =>
        backend.downloadOffered(item, item.getURL(), contents?.getURL() ?? "")
    );
    app.on("second-instance", (_event, _args, _folder, data) => {
        if (window.isMinimized()) window.restore();
        if (!dontDisturb) window.focus();
        void backend.openFiles((data as { files: string[] }).files);
    });

    protocol.handle(
        SCHEME,
        createSchemeHandler(
            {
                web: resource("web", "web/dist"),
                libraryBar: path.join(assets, "library-bar"),
                fonts: path.join(assets, "fonts"),
                thumbnails: dataFolders.thumbnails,
                openBooks: dataFolders.openBooks,
            },
            openBook
        )
    );
    keepPagesInApp(window);
    reportPageErrors(window);
    await backend.start(resource("The_Moon_and_the_Cap.bloompub", "mobile/assets/books/The_Moon_and_the_Cap.bloompub"));
    void backend.openFiles(filesToOpen);
    let closing = false;
    window.once("close", () => (closing = true));
    await window.loadURL(`${APP_ORIGIN}/index.html`).catch((e) => {
        // A window that the user closes while its page loads ends the load, and nothing is wrong.
        if (!closing) throw e;
    });
}

// In development, Electron's own program comes first and the app's folder second.
const files = filesInArguments(process.argv.slice(app.isPackaged ? 1 : 2), (file) => path.resolve(file));
protocol.registerSchemesAsPrivileged([schemePrivileges]);
app.on("window-all-closed", () => app.quit());
// The app has one window. A second start gives its files to the first app, and ends.
if (app.requestSingleInstanceLock({ files })) {
    app.whenReady()
        .then(() => startApp(files))
        .catch((e) => {
            logError(`The app could not start: ${errorWithStack(e)}`);
            if (!automation) dialog.showErrorBox(app.getName(), strings["app.startup.failed"].message);
            app.exit(1);
        });
} else app.quit();
