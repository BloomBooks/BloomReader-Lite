// The Electron main process. For now it only shows the frontend from packages/web; no backend answers its requests yet.

import { app, BrowserWindow, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

// When set, the app checks that the frontend rendered and that websites go to the browser, saves a picture of the
// window, and quits. See scripts/smokeTest.mjs.
const smokeTestScreenshot = process.env.BRL_SMOKE_TEST_SCREENSHOT;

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
        show: !smokeTestScreenshot,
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
    return window;
}

async function runSmokeTest(window) {
    const fail = (reason) => {
        console.error(`Smoke test failed: ${reason}`);
        app.exit(1);
    };
    setTimeout(() => fail("timed out before the frontend rendered"), 30_000);
    // Record the websites that the app would open in the browser, instead of opening them.
    const websitesOpened = [];
    shell.openExternal = async (url) => {
        websitesOpened.push(url);
    };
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
        await sleep(2000);
        const image = await window.webContents.capturePage();
        fs.writeFileSync(smokeTestScreenshot, image.toPNG());

        // The "Get more books" button sets window.location to Bloom Library.
        const pageUrl = window.webContents.getURL();
        await window.webContents.executeJavaScript(`
            [...document.querySelectorAll("button")]
                .find((button) => button.textContent.includes("Get more books"))
                .click();`);
        await sleep(1000);
        const urlAfterClick = window.webContents.getURL();
        if (urlAfterClick !== pageUrl) {
            fail(`the app navigated to ${urlAfterClick}`);
            return;
        }
        if (websitesOpened.length === 0) {
            fail("the library button did not open a website in the browser");
            return;
        }
        console.log(`Smoke test passed. The library button opened ${websitesOpened[0]} in the browser.`);
        console.log(`Screenshot: ${smokeTestScreenshot}`);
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
