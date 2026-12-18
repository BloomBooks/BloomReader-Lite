// The in-app half of scripts/smokeTest.mjs. index.mjs loads it before main.mjs when BRL_SMOKE_TEST_SCREENSHOT is set.
// It checks that the window shows the frontend, saves a picture of it to that path, and checks that the "Get more books"
// button opens Bloom Library in the app, that the library bar shows the page's title, and that the bar's Back and My Books
// lead back to the book list. It quits with 0 when all is well or 1 when not.

import { app, shell } from "electron";
import fs from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const screenshotPath = process.env.BRL_SMOKE_TEST_SCREENSHOT;

function fail(reason) {
    console.error(`Smoke test failed: ${reason}`);
    app.exit(1);
}

setTimeout(() => fail("timed out"), 50_000);

// Record the websites that the app would open in the browser, instead of opening them.
const websitesOpened = [];
shell.openExternal = async (url) => {
    websitesOpened.push(url);
};

// Record where each page starts to go, which is known before the network answers.
const navigationsStarted = new WeakMap();
app.on("web-contents-created", (_event, webContents) =>
    webContents.on("did-start-navigation", (details) => {
        if (details.isMainFrame) navigationsStarted.set(webContents, details.url);
    })
);

app.on("browser-window-created", (_event, window) => {
    window.webContents.on("did-fail-load", (_event, code, description, url) =>
        fail(`could not load ${url}: ${code} ${description}`)
    );
    window.webContents.once("did-finish-load", () => checkWindow(window).catch((error) => fail(error.message)));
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

    const pageUrl = window.webContents.getURL();
    for (const button of ["Back", "My Books"]) {
        const bar = await openLibrary(window);
        if (window.webContents.getURL() !== pageUrl) throw new Error(`the app navigated to ${window.webContents.getURL()}`);
        if (websitesOpened.length) throw new Error(`the library button opened ${websitesOpened[0]} in the browser`);
        const site = window.contentView.children.find((view) => view !== bar);
        if (!bar || !navigationsStarted.get(site?.webContents)?.includes("bloomlibrary.org")) {
            throw new Error("the library button did not show Bloom Library under the library bar");
        }
        if (button === "Back") {
            // The bar shows the title of the library's page once the page has one, as on Android.
            const barTitle = () => bar.webContents.executeJavaScript(`document.getElementById("title").textContent`);
            const pageTitleShown = async () => (await barTitle()) === site.webContents.getTitle() && !site.webContents.isLoading();
            if (!(await waitFor(pageTitleShown, 20_000))) {
                throw new Error(`the library bar shows "${await barTitle()}", not the page's title "${site.webContents.getTitle()}"`);
            }
        }
        // The library is on its first page, so Back and My Books both lead to the book list.
        await bar.webContents.executeJavaScript(`document.querySelector('[aria-label="${button}"]').click();`);
        if (!(await waitFor(() => !window.contentView.children.length))) {
            throw new Error(`the library bar's ${button} button did not close the library`);
        }
    }
    console.log("Smoke test passed: the book list rendered, and the library opened in the app with its page's title and closed again.");
    console.log(`Screenshot: ${screenshotPath}`);
    app.exit(0);
}

/** Clicks "Get more books", which sets window.location to Bloom Library, and returns the library's bar once it loads. */
async function openLibrary(window) {
    await window.webContents.executeJavaScript(`
        [...document.querySelectorAll("button")]
            .find((button) => button.textContent.includes("Get more books"))
            .click();`);
    const findBar = () =>
        window.contentView.children.find(
            (view) => view.webContents.getURL().endsWith("libraryBar.html") && !view.webContents.isLoading()
        );
    await waitFor(findBar);
    return findBar();
}

/** Checks a condition, which may be async, every 100 ms for up to `milliseconds`, and returns whether it came true. */
async function waitFor(condition, milliseconds = 5000) {
    for (let waited = 0; waited < milliseconds; waited += 100) {
        if (await condition()) return true;
        await sleep(100);
    }
    return false;
}
