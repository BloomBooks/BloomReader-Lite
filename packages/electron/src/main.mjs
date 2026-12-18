// The Electron main process. It shows the frontend from packages/web and opens Bloom Library in the app (library.mjs);
// no backend answers the frontend's requests yet, so each of them fails at once (bridgePreload.cjs).

import { app, BrowserWindow, screen, shell } from "electron";
import path from "node:path";
import { openLibrary } from "./library.mjs";
import { destinationOf } from "./navigation.mjs";
import { describeMonitorSetting, monitorVariable, opensOffEveryMonitor, windowBounds } from "./windowPlacement.mjs";

// Switches that BloomDesktop also takes. --automation, for a run that the developer is not driving by hand, lets
// BLOOM_AUTOMATION_MONITOR choose where the window goes (windowPlacement.mjs). --dont-disturb shows the window without
// taking the keyboard focus from whatever the developer is doing.
const automation = app.commandLine.hasSwitch("automation");
const dontDisturb = app.commandLine.hasSwitch("dont-disturb");
const monitorSetting = automation ? process.env[monitorVariable] : undefined;
// Chromium stops painting a window that no monitor shows, so a window off every monitor needs that check turned off.
if (opensOffEveryMonitor(monitorSetting)) {
    app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");
}
const windowSize = { width: 1000, height: 750 };

function frontendIndexPath() {
    // electron-builder.json5 copies packages/web/dist to resources/web.
    return app.isPackaged
        ? path.join(process.resourcesPath, "web", "index.html")
        : path.join(import.meta.dirname, "..", "..", "web", "dist", "index.html");
}

function createWindow() {
    const displays = screen.getAllDisplays();
    if (automation) console.log(describeMonitorSetting(monitorSetting, displays));
    const window = new BrowserWindow({
        ...windowBounds(monitorSetting, displays, screen.getPrimaryDisplay(), windowSize),
        show: !dontDisturb,
        // Apart from the preload, which gives the frontend its transport to a backend (bridge.mjs), these are Electron's
        // defaults, stated so that a change to them shows in a review.
        webPreferences: {
            preload: path.join(import.meta.dirname, "bridgePreload.cjs"),
            contextIsolation: true,
            sandbox: true,
            nodeIntegration: false,
        },
    });
    if (dontDisturb) window.once("ready-to-show", () => window.showInactive());
    window.removeMenu();

    // A link with a target would otherwise open a new Electron window. Every website, Bloom Library included, goes to the
    // user's browser instead: only the "Get more books" button, which navigates, opens the library in the app.
    window.webContents.setWindowOpenHandler(({ url }) => {
        if (destinationOf(window.webContents.getURL(), url) !== "app") shell.openExternal(url);
        return { action: "deny" };
    });
    // The "Get more books" button sets window.location to Bloom Library. The library opens over the book list instead
    // of replacing it, under a bar that leads back to it.
    window.webContents.on("will-navigate", (event, url) => {
        const destination = destinationOf(window.webContents.getURL(), url);
        if (destination === "app") return;
        event.preventDefault();
        if (destination === "library") openLibrary(window, url);
        else shell.openExternal(url);
    });

    window.loadFile(frontendIndexPath());
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => app.quit());
