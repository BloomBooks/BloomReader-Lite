// Bloom Library inside the app, as in Bloom Reader: the site fills the window below a bar with Back, the page's title and
// "My Books". The book list stays loaded underneath, so closing the library shows it as it was.

import { ipcMain, shell, WebContentsView } from "electron";
import path from "node:path";
import { libraryAppCommand, libraryKeyAction, libraryTitle, opensInBrowser } from "./navigation.mjs";

// The height of the bar in packages/mobile/src/components/LibraryBar.tsx, which follows Android's app bar.
const barHeight = 56;
// For the bar and the site. Apart from the preload, these are Electron's defaults, stated so that a change to them shows
// in a review.
const webPreferences = {
    preload: path.join(import.meta.dirname, "libraryPreload.cjs"),
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
};

/**
 * The library that is open, if any. The app has one window, so it has at most one.
 * @type {{ window: import("electron").BrowserWindow, bar: WebContentsView, site: WebContentsView, layout: () => void } | undefined}
 */
let open;

// Messages from the bar's buttons and from the site, through window.ParentProxy (libraryPreload.cjs).
// The site sends go_home, as it does in Bloom Reader. Only the bar sends library-back.
ipcMain.on("library-message", (event, messageType) => {
    if (!open) return;
    const fromBar = event.sender === open.bar.webContents;
    if (fromBar || (messageType === "go_home" && event.sender === open.site.webContents)) act(messageType);
    // A click in the bar takes the keyboard there; it goes back to the site, which is what the keys are for.
    if (fromBar) open?.site.webContents.focus();
});

/**
 * Does what the bar's buttons do: "library-back" for Back, "go_home" for My Books.
 * @param {string} messageType
 */
function act(messageType) {
    if (messageType === "library-back") goBack();
    else if (messageType === "go_home") closeLibrary();
}

/**
 * An event handler that does what `toMessageType` says its event stands for, and nothing for any other event.
 * @template T
 * @param {(input: T) => string | undefined} toMessageType
 * @returns {(event: { preventDefault(): void }, input: T) => void}
 */
function actOn(toMessageType) {
    return (event, input) => {
        const messageType = toMessageType(input);
        if (!messageType) return;
        event.preventDefault();
        act(messageType);
    };
}

// A keyboard's Back and Home keys and a mouse's Back button reach the window as app commands.
const onAppCommand = actOn(libraryAppCommand);

function closeLibrary() {
    if (!open) return;
    const { window, bar, site, layout } = open;
    open = undefined;
    window.off("resize", layout);
    window.off("app-command", onAppCommand);
    window.contentView.removeChildView(site);
    window.contentView.removeChildView(bar);
    site.webContents.close();
    bar.webContents.close();
    // The keyboard goes back to the book list, which kept its own focus.
    window.webContents.focus();
}

// Back goes to the site's page before, and from the first page to the book list, as in Bloom Reader.
function goBack() {
    if (!open) return;
    const history = open.site.webContents.navigationHistory;
    if (history.canGoBack()) history.goBack();
    else closeLibrary();
}

/**
 * @param {import("electron").BrowserWindow} window
 * @param {string} url
 */
export function openLibrary(window, url) {
    if (open) closeLibrary();
    const bar = new WebContentsView({ webPreferences });
    const site = new WebContentsView({ webPreferences });

    const layout = () => {
        const { width, height } = window.getContentBounds();
        bar.setBounds({ x: 0, y: 0, width, height: barHeight });
        site.setBounds({ x: 0, y: barHeight, width, height: Math.max(0, height - barHeight) });
    };
    const showTitle = () =>
        bar.webContents.executeJavaScript(
            `setTitle(${JSON.stringify(libraryTitle(site.webContents.getTitle(), site.webContents.getURL()))})`
        );
    open = { window, bar, site, layout };

    // As in Bloom Reader, every link loads in the library, except one marked external=true, which goes to the browser.
    site.webContents.setWindowOpenHandler(({ url: linkUrl }) => {
        if (opensInBrowser(linkUrl)) shell.openExternal(linkUrl);
        else site.webContents.loadURL(linkUrl);
        return { action: "deny" };
    });
    site.webContents.on("will-navigate", (event, linkUrl) => {
        if (opensInBrowser(linkUrl)) {
            event.preventDefault();
            shell.openExternal(linkUrl);
        }
    });
    // A keyboard cannot Tab from one view into another, so the bar's buttons also have the Alt keys that browsers use.
    for (const view of [site, bar]) view.webContents.on("before-input-event", actOn(libraryKeyAction));
    site.webContents.on("page-title-updated", showTitle);
    bar.webContents.on("did-finish-load", showTitle);

    window.contentView.addChildView(site);
    window.contentView.addChildView(bar);
    layout();
    window.on("resize", layout);
    window.on("app-command", onAppCommand);
    bar.webContents.loadFile(path.join(import.meta.dirname, "libraryBar.html"));
    site.webContents.loadURL(url);
    // The keyboard goes to the library, not to the book list hidden under it.
    site.webContents.focus();
}
