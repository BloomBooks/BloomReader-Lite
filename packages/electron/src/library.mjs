// Bloom Library inside the app, as in Bloom Reader: the site fills the window below a bar with Back, the page's title and
// "My Books". The book list stays loaded underneath, so closing the library shows it as it was.

import { ipcMain, shell, WebContentsView } from "electron";
import path from "node:path";
import { libraryTitle, opensInBrowser } from "./navigation.mjs";

// The height of the bar in packages/mobile/src/components/LibraryBar.tsx, which follows Android's app bar.
const barHeight = 56;
const preload = path.join(import.meta.dirname, "libraryPreload.cjs");

/** The library that is open, if any: { window, bar, site, layout }. The app has one window, so it has at most one. */
let open;

// Messages from the bar's buttons and from the site, through window.ParentProxy (libraryPreload.cjs).
ipcMain.on("library-message", (event, messageType) => {
    if (!open) return;
    // Only the bar's Back button sends library-back.
    if (messageType === "library-back" && event.sender === open.bar.webContents) goBack();
    // The site sends go_home, as it does in Bloom Reader, and so does the bar's My Books button.
    else if (messageType === "go_home" && [open.bar.webContents, open.site.webContents].includes(event.sender)) {
        closeLibrary();
    }
});

function closeLibrary() {
    const { window, bar, site, layout } = open;
    open = undefined;
    window.off("resize", layout);
    window.contentView.removeChildView(site);
    window.contentView.removeChildView(bar);
    site.webContents.close();
    bar.webContents.close();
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
    site.webContents.on("page-title-updated", showTitle);
    bar.webContents.on("did-finish-load", showTitle);

    window.contentView.addChildView(site);
    window.contentView.addChildView(bar);
    layout();
    window.on("resize", layout);
    bar.webContents.loadFile(path.join(import.meta.dirname, "libraryBar.html"));
    site.webContents.loadURL(url);
}
