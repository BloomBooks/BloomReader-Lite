// The Electron main process. For now it only shows the frontend from packages/web; no backend answers its requests yet.

import { app, BrowserWindow, shell } from "electron";
import path from "node:path";

function frontendIndexPath() {
    // electron-builder.json5 copies packages/web/dist to resources/web.
    return app.isPackaged
        ? path.join(process.resourcesPath, "web", "index.html")
        : path.join(import.meta.dirname, "..", "..", "web", "dist", "index.html");
}

/** Returns whether the URL was a website's, and so went to the user's browser. */
function openWebsiteInBrowser(url) {
    const isWebsite = url.startsWith("https:") || url.startsWith("http:");
    if (isWebsite) {
        shell.openExternal(url);
    }
    return isWebsite;
}

function createWindow() {
    const window = new BrowserWindow({
        width: 1000,
        height: 750,
    });
    window.removeMenu();

    // Websites open in the user's browser. Without these handlers, a link with a target would open a new Electron
    // window, and a page that sets window.location (the "Get more books" button) would replace the app, which has no
    // Back button to return to it.
    window.webContents.setWindowOpenHandler(({ url }) => {
        openWebsiteInBrowser(url);
        return { action: "deny" };
    });
    window.webContents.on("will-navigate", (event, url) => {
        if (openWebsiteInBrowser(url)) {
            event.preventDefault();
        }
    });

    window.loadFile(frontendIndexPath());
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => app.quit());
