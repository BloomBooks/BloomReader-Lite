// Decisions about where a page goes, kept apart from Electron so that tests can call them.

function isWebsite(url) {
    const { protocol } = new URL(url);
    return protocol === "http:" || protocol === "https:";
}

/**
 * Where a navigation of the app's main window should go. A website opened from the book list is Bloom Library (the
 * "Get more books" button), which the app shows under its library bar. In a book, a link to a website goes to the
 * user's browser.
 */
export function destinationOf(fromUrl, toUrl) {
    if (!isWebsite(toUrl)) return "app";
    return new URL(fromUrl).pathname.endsWith("/bloomplayer.htm") ? "browser" : "library";
}

/** In Bloom Library, as in Bloom Reader, a link whose `external` parameter is `true` opens in the user's browser. */
export function opensInBrowser(url) {
    return isWebsite(url) && new URL(url).searchParams.get("external") === "true";
}

/** The library bar's title: the page's title, or "Bloom Reader", as on Android, until the page has a title of its own. */
export function libraryTitle(pageTitle, url) {
    return pageTitle && !url.endsWith(pageTitle) ? pageTitle : "Bloom Reader";
}
