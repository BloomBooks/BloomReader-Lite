// Bloom Library inside the app, as in Bloom Reader: the site fills the window below a bar with Back, the page's title and
// "My Books". The book list stays loaded underneath, so closing the library shows it as it was.

import { ipcMain, shell, WebContentsView } from "electron";
import path from "node:path";
import { libraryKeyAction, libraryTitle, opensInBrowser } from "./navigation.mjs";

// The height of the bar in packages/mobile/src/components/LibraryBar.tsx, which follows Android's app bar.
const barHeight = 56;
const preload = path.join(import.meta.dirname, "libraryPreload.cjs");

/** The library that is open, if any: { window, bar, site, layout }. The app has one window, so it has at most one. */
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

/** Does what the bar's buttons do: "library-back" for Back, "go_home" for My Books. */
function act(messageType) {
    if (messageType === "library-back") goBack();
    else if (messageType === "go_home") closeLibrary();
}

function closeLibrary() {
    const { window, bar, site, layout } = open;
    open = undefined;
    window.off("resize", layout);
    window.contentView.removeChildView(site);
    window.contentView.removeChildView(bar);
    site.webContents.close();
    bar.webContents.close();
    // The keyboard goes back to the book list, which kept its own focus.
    window.webContents.focus();
}

// Back goes to the site's page before, and from the first page to the book list, as in Bloom Reader.
function goBack() {
    const history = open.site.webContents.navigationHistory;
    if (history.canGoBack()) history.goBack();
    else closeLibrary();
}

export function openLibrary(window, url) {
    if (open) closeLibrary();
    const bar = new WebContentsView({ webPreferences: { preload } });
    const site = new WebContentsView({ webPreferences: { preload } });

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
    // A keyboard cannot Tab from one view into another, so the bar's buttons also have the keys that browsers use.
    for (const view of [site, bar]) {
        view.webContents.on("before-input-event", (event, input) => {
            const messageType = libraryKeyAction(input);
            if (!messageType) return;
            event.preventDefault();
            act(messageType);
        });
    }
    site.webContents.on("page-title-updated", showTitle);
    bar.webContents.on("did-finish-load", showTitle);

    window.contentView.addChildView(site);
    window.contentView.addChildView(bar);
    layout();
    window.on("resize", layout);
    bar.webContents.loadFile(path.join(import.meta.dirname, "libraryBar.html"));
    site.webContents.loadURL(url);
    // The keyboard goes to the library, not to the book list hidden under it.
    site.webContents.focus();
}
