// The in-app half of scripts/smokeTest.mjs. index.mjs loads it before main.mjs when BRL_SMOKE_TEST_SCREENSHOT is set.
// It checks that the window shows the frontend and saves a picture of it to that path. Then it checks that the "Get more
// books" button opens Bloom Library in the app, that the library bar shows the page's title, that a link marked
// external=true goes to the browser, that Back steps back through the library, and that Back, My Books, the site's
// go_home, the keys Alt+Left and Alt+Home, and the Back app command lead back to the book list, each moving
// the keyboard focus along. It quits with 0 when all is well or 1 when not.

import { app, shell } from "electron";
import fs from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

// index.mjs loads this file only when the variable is set.
const screenshotPath = /** @type {string} */ (process.env.BRL_SMOKE_TEST_SCREENSHOT);

/** @typedef {import("electron").BrowserWindow} BrowserWindow */
/** @typedef {import("electron").WebContentsView} WebContentsView */
/** @typedef {import("electron").WebContents} WebContents */

/** @param {string} reason */
function fail(reason) {
    console.error(`Smoke test failed: ${reason}`);
    app.exit(1);
}

// scripts/smokeTest.mjs gives the app 90 seconds, so this must stay below that for the failure to be reported.
setTimeout(() => fail("timed out"), 80_000);

// Record the websites that the app would open in the browser, instead of opening them.
/** @type {string[]} */
const websitesOpened = [];
shell.openExternal = async (url) => {
    websitesOpened.push(url);
};

// Record where each page starts to go, which is known before the network answers.
/** @type {WeakMap<WebContents, string>} */
const navigationsStarted = new WeakMap();
// Record which page the app last gave the keyboard focus to. A window that --dont-disturb keeps inactive has no focus to
// check, so the test checks what the app asked for.
/** @type {WebContents | undefined} */
let focusedLast;
app.on("web-contents-created", (_event, webContents) => {
    webContents.on("did-start-navigation", (details) => {
        if (details.isMainFrame) navigationsStarted.set(webContents, details.url);
    });
    const focus = webContents.focus;
    webContents.focus = () => {
        focusedLast = webContents;
        focus.call(webContents);
    };
});

app.on("browser-window-created", (_event, window) => {
    window.webContents.on("did-fail-load", (_event, code, description, url) =>
        fail(`could not load ${url}: ${code} ${description}`)
    );
    window.webContents.once("did-finish-load", () => checkWindow(window).catch((error) => fail(error.message)));
});

/** @param {BrowserWindow} window */
async function checkWindow(window) {
    // React renders after the page loads, so wait for the root element to fill.
    const rendered = () => window.webContents.executeJavaScript(`!!document.getElementById("root")?.childElementCount`);
    if (!(await waitFor(rendered, 30_000))) throw new Error("the book list did not render");
    // Give images and fonts a moment, so that the picture shows the finished page.
    await sleep(2000);
    const image = await window.webContents.capturePage();
    fs.writeFileSync(screenshotPath, image.toPNG());

    const pageUrl = window.webContents.getURL();
    // Each way of leaving the library from its first page.
    /** @type {Record<string, (bar: WebContentsView, site: WebContentsView) => unknown>} */
    const leaveBy = {
        Back: (bar) => clickBarButton(bar, "Back"),
        "My Books": (bar) => clickBarButton(bar, "My Books"),
        go_home: (_bar, site) => site.webContents.executeJavaScript(`window.ParentProxy.postMessage("go_home");`),
        "Alt+Left": (_bar, site) => site.webContents.sendInputEvent({ type: "keyDown", keyCode: "Left", modifiers: ["alt"] }),
        "Alt+Home": (_bar, site) => site.webContents.sendInputEvent({ type: "keyDown", keyCode: "Home", modifiers: ["alt"] }),
        // What Windows sends the window for a keyboard's Back key and a mouse's Back button.
        "the Back app command": () => window.emit("app-command", { preventDefault() {} }, "browser-backward"),
    };
    for (const [leave, leaveLibrary] of Object.entries(leaveBy)) {
        const bar = await openLibrary(window);
        if (window.webContents.getURL() !== pageUrl) throw new Error(`the app navigated to ${window.webContents.getURL()}`);
        if (websitesOpened.length) throw new Error(`the library button opened ${websitesOpened[0]} in the browser`);
        const site = libraryViews(window).find((view) => view !== bar);
        if (!bar || !site || !navigationsStarted.get(site.webContents)?.includes("bloomlibrary.org")) {
            throw new Error("the library button did not show Bloom Library under the library bar");
        }
        if (focusedLast !== site.webContents) throw new Error("the keyboard did not go to the library when it opened");
        // go_home needs the site's page to have loaded, which these checks wait for.
        if (leave === "go_home") await checkInsideLibrary(window, bar, site);
        await leaveLibrary(bar, site);
        if (!(await waitFor(() => !libraryOpen(window)))) {
            throw new Error(`${leave} on the library's first page did not close the library`);
        }
        if (focusedLast !== window.webContents) throw new Error(`the keyboard did not go back to the book list after ${leave}`);
    }
    if (window.listenerCount("app-command")) throw new Error("the closed library still listens for app commands");
    console.log("Smoke test passed: the book list rendered, and the library opened in the app and worked from its bar, its keys and the site.");
    console.log(`Screenshot: ${screenshotPath}`);
    app.exit(0);
}

/**
 * Checks what happens inside the library: the bar shows the page's title, a link marked external=true goes to the
 * browser, and Back from a later page returns to the page before it, keeping the library open and the keyboard on it.
 * @param {BrowserWindow} window
 * @param {WebContentsView} bar
 * @param {WebContentsView} site
 */
async function checkInsideLibrary(window, bar, site) {
    const barTitle = () => bar.webContents.executeJavaScript(`document.getElementById("title").textContent`);
    const pageTitleShown = async () => (await barTitle()) === site.webContents.getTitle() && !site.webContents.isLoading();
    if (!(await waitFor(pageTitleShown, 20_000))) {
        throw new Error(`the library bar shows "${await barTitle()}", not the page's title "${site.webContents.getTitle()}"`);
    }

    const firstPage = site.webContents.getURL();
    const externalLink = "https://bloomlibrary.org/about?external=true";
    await site.webContents.executeJavaScript(`location.href = ${JSON.stringify(externalLink)};`);
    if (!(await waitFor(() => websitesOpened.includes(externalLink)))) {
        throw new Error("a link marked external=true did not go to the browser");
    }
    if (site.webContents.getURL() !== firstPage) throw new Error("a link marked external=true also changed the library's page");
    websitesOpened.length = 0;

    // A second page in the library's history, made without the network. (Chromium's Back skips an entry that a page adds
    // itself without a click, so the main process loads it.)
    await site.webContents.loadURL("data:text/html,<title>Second page</title>");
    focusedLast = undefined;
    await clickBarButton(bar, "Back");
    await waitFor(() => !libraryOpen(window) || site.webContents.getURL() === firstPage, 20_000);
    if (!libraryOpen(window)) throw new Error("Back on a later page of the library closed the library");
    if (site.webContents.getURL() !== firstPage) {
        throw new Error("Back on a later page of the library did not return to the page before");
    }
    if (focusedLast !== site.webContents) throw new Error("the keyboard stayed on the library bar after Back");
}

/** @param {BrowserWindow} window */
function libraryOpen(window) {
    return window.contentView.children.length > 0;
}

/**
 * The library's bar and site, which are the only views that the app adds to its window.
 * @param {BrowserWindow} window
 */
function libraryViews(window) {
    return /** @type {WebContentsView[]} */ (window.contentView.children);
}

/**
 * @param {WebContentsView} bar
 * @param {string} label
 */
function clickBarButton(bar, label) {
    return bar.webContents.executeJavaScript(`document.querySelector('[aria-label="${label}"]').click();`);
}

/** Clicks "Get more books", which asks the main process to open Bloom Library, and returns the library's bar once it loads. */
/** @param {BrowserWindow} window */
async function openLibrary(window) {
    await window.webContents.executeJavaScript(`
        [...document.querySelectorAll("button")]
            .find((button) => button.textContent.includes("Get more books"))
            .click();`);
    const findBar = () =>
        libraryViews(window).find(
            (view) => view.webContents.getURL().endsWith("libraryBar.html") && !view.webContents.isLoading()
        );
    await waitFor(findBar);
    return findBar();
}

/** Checks a condition, which may be async, every 100 ms for up to `milliseconds`, and returns whether it came true. */
/**
 * @param {() => unknown} condition
 * @param {number} [milliseconds]
 */
async function waitFor(condition, milliseconds = 5000) {
    for (let waited = 0; waited < milliseconds; waited += 100) {
        if (await condition()) return true;
        await sleep(100);
    }
    return false;
}
