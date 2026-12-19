/** The oldest Chrome in the WebView that Bloom Player and Bloom Library work in, as in the existing Bloom Reader. */
export const MIN_WEBVIEW_CHROME_VERSION = 54;

/**
 * Whether the device's WebView is new enough, by its user agent, the test that the existing Bloom Reader's
 * haveCurrentWebView makes: it must be Android's System WebView, whose user agent has "; wv)", and its Chrome version
 * must be at least MIN_WEBVIEW_CHROME_VERSION.
 */
export function haveCurrentWebView(userAgent: string): boolean {
    if (!userAgent.includes("; wv)")) return false;
    const match = /Chrome\/(\d+)\./.exec(userAgent);
    return match !== null && Number(match[1]) >= MIN_WEBVIEW_CHROME_VERSION;
}
