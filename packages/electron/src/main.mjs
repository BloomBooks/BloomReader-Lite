// The Electron main process. It shows the frontend from packages/web and opens Bloom Library in the app (library.mjs)
// when the frontend asks for it (bridge.mjs); no backend answers the frontend's other requests yet.

import { app, BrowserWindow, ipcMain, screen, shell } from "electron";
import path from "node:path";
import { answerTo } from "./bridge.mjs";
import { openLibrary } from "./library.mjs";
import { isWebsite } from "./navigation.mjs";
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
// The same page as LIBRARY_URL in packages/shared/src/constants/libraryUrl.ts, which is not packaged with this app.
const libraryUrl = "https://alpha.bloomlibrary.org/app-hosted-v1/langs";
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
        // Apart from the preload, these are Electron's defaults, stated so that a change to them shows in a review.
        webPreferences: { preload: path.join(import.meta.dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    if (dontDisturb) window.once("ready-to-show", () => window.showInactive());
    window.removeMenu();

    // The preload sends the frontend's bridge messages here. Only this window has that preload.
    ipcMain.removeAllListeners("bridge-message");
    ipcMain.on("bridge-message", (_event, message) => {
        const answer = answerTo(String(message), () => openLibrary(window, libraryUrl));
        if (answer) window.webContents.executeJavaScript(`window.bloomReader.receive(${JSON.stringify(answer)});`);
    });

    // A link to a website, as in a book, goes to the user's browser: it may neither open a new Electron window nor take
    // the place of the app's page.
    window.webContents.setWindowOpenHandler(({ url }) => {
        if (isWebsite(url)) shell.openExternal(url);
        return { action: "deny" };
    });
    window.webContents.on("will-navigate", (event, url) => {
        if (!isWebsite(url)) return;
        event.preventDefault();
        shell.openExternal(url);
    });

    window.loadFile(frontendIndexPath());
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => app.quit());
