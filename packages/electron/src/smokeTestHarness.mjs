// The in-app half of scripts/smokeTest.mjs. index.mjs loads it before main.mjs when BRL_SMOKE_TEST_SCREENSHOT is set.
// It checks that the window shows the frontend and that the "Get more books" button goes to the browser instead of
// replacing the app, saves a picture of the window to that path, and quits with 0 when all is well or 1 when not.

import { app, shell } from "electron";
import fs from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const screenshotPath = process.env.BRL_SMOKE_TEST_SCREENSHOT;

function fail(reason) {
    console.error(`Smoke test failed: ${reason}`);
    app.exit(1);
}

setTimeout(() => fail("timed out before the frontend rendered"), 30_000);

// Record the websites that the app would open in the browser, instead of opening them.
const websitesOpened = [];
shell.openExternal = async (url) => {
    websitesOpened.push(url);
};

app.on("browser-window-created", (_event, window) => {
    // The test needs no one to see the window, and capturePage works on a hidden one.
    window.hide();
    window.webContents.on("did-fail-load", (_event, code, description, url) =>
        fail(`could not load ${url}: ${code} ${description}`)
    );
    window.webContents.once("did-finish-load", () => checkWindow(window));
});

async function checkWindow(window) {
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
    fs.writeFileSync(screenshotPath, image.toPNG());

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
    console.log(`Screenshot: ${screenshotPath}`);
    app.exit(0);
}
