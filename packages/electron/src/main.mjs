// The Electron main process. For now it only shows the frontend from packages/web; no backend answers its requests yet.

import { app, BrowserWindow, shell } from "electron";
import fs from "node:fs";
import path from "node:path";

// When set, the app checks that the frontend rendered, saves a picture of the window, and quits. See scripts/smokeTest.mjs.
const smokeTestScreenshot = process.env.BRL_SMOKE_TEST_SCREENSHOT;

function frontendIndexPath() {
    // electron-builder.json5 copies packages/web/dist to resources/web.
    return app.isPackaged
        ? path.join(process.resourcesPath, "web", "index.html")
        : path.join(import.meta.dirname, "..", "..", "web", "dist", "index.html");
}

function createWindow() {
    const window = new BrowserWindow({
        width: 1000,
        height: 750,
        show: !smokeTestScreenshot,
    });
    window.removeMenu();

    // Without this, a link to a website would open in a new Electron window instead of the user's browser.
    window.webContents.setWindowOpenHandler(({ url }) => {
        if (url.startsWith("https:") || url.startsWith("http:")) {
            shell.openExternal(url);
        }
        return { action: "deny" };
    });

    window.loadFile(frontendIndexPath());
    return window;
}

async function runSmokeTest(window) {
    const fail = (reason) => {
        console.error(`Smoke test failed: ${reason}`);
        app.exit(1);
    };
    setTimeout(() => fail("timed out before the frontend rendered"), 30_000);
    window.webContents.on("did-fail-load", (_event, code, description, url) =>
        fail(`could not load ${url}: ${code} ${description}`)
    );
    window.webContents.once("did-finish-load", async () => {
        // React renders after the page loads, so wait for the root element to fill.
        // If it never does, the timeout above fails the test.
        await window.webContents.executeJavaScript(`
            new Promise((resolve) => {
                const check = () => {
                    if (document.getElementById("root")?.childElementCount) resolve();
                    else setTimeout(check, 100);
                };
                check();
            })`);
        // Give images and fonts a moment, so that the picture shows the finished page.
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const image = await window.webContents.capturePage();
        fs.writeFileSync(smokeTestScreenshot, image.toPNG());
        console.log(`Smoke test passed. Screenshot: ${smokeTestScreenshot}`);
        app.exit(0);
    });
}

app.whenReady().then(() => {
    const window = createWindow();
    if (smokeTestScreenshot) {
        runSmokeTest(window);
    }
});

app.on("window-all-closed", () => app.quit());
