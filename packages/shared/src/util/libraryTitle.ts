/**
 * The title in Bloom Library's bar for the page that its WebView shows, as the existing Bloom Reader's library screen
 * takes it from each title that the page receives: the page's title, or the app's name, "Bloom Reader", until the page
 * has one. Until a page has a title, Android gives its address.
 */
export function libraryTitle(title: string | undefined, url: string): string {
    return title && !url.endsWith(title) ? title : "Bloom Reader";
}
