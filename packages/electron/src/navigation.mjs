// Decisions about where a page goes, kept apart from Electron so that tests can call them.

/** @param {string} url */
function isWebsite(url) {
    const { protocol } = new URL(url);
    return protocol === "http:" || protocol === "https:";
}

/**
 * Where a navigation of the app's main window should go. A website opened from the book list is Bloom Library (the
 * "Get more books" button), which the app shows under its library bar. In a book, a link to a website goes to the
 * user's browser.
 * @param {string} fromUrl
 * @param {string} toUrl
 * @returns {"app" | "library" | "browser"}
 */
export function destinationOf(fromUrl, toUrl) {
    if (!isWebsite(toUrl)) return "app";
    return new URL(fromUrl).pathname.endsWith("/bloomplayer.htm") ? "browser" : "library";
}

/**
 * In Bloom Library, as in Bloom Reader, a link whose `external` parameter is `true` opens in the user's browser.
 * @param {string} url
 */
export function opensInBrowser(url) {
    return isWebsite(url) && new URL(url).searchParams.get("external") === "true";
}

/**
 * The message of the library bar's button that a key press stands for ("library-back" or "go_home"), if any, from an
 * Electron `before-input-event` input. The keys are the ones web browsers use for Back and Home, because a keyboard
 * cannot Tab from the site into the bar. A keyboard's own Back and Home keys reach the window as app commands instead.
 * @param {{ type: string, key: string, alt?: boolean, control?: boolean, shift?: boolean, meta?: boolean }} input
 * @returns {string | undefined}
 */
export function libraryKeyAction({ type, key, alt, control, shift, meta }) {
    if (type !== "keyDown" || !alt || control || shift || meta) return undefined;
    if (key === "ArrowLeft") return "library-back";
    if (key === "Home") return "go_home";
    return undefined;
}

/** @type {Record<string, string>} */
const appCommands = { "browser-backward": "library-back", "browser-home": "go_home" };

/**
 * The message of the library bar's button that a Windows app command stands for, if any: what a keyboard's Back and Home
 * keys and a mouse's Back button send to a window.
 * @param {string} command
 * @returns {string | undefined}
 */
export function libraryAppCommand(command) {
    return appCommands[command];
}

/**
 * The library bar's title: the page's title, or "Bloom Reader", as on Android, until the page has a title of its own.
 * @param {string} pageTitle
 * @param {string} url
 */
export function libraryTitle(pageTitle, url) {
    return pageTitle && !url.endsWith(pageTitle) ? pageTitle : "Bloom Reader";
}
