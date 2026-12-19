/**
 * The oldest Chrome in the WebView that Bloom Player works in: Bloom Player 2.22 needs Chrome 80. The existing Bloom
 * Reader, whose Bloom Player is older, asks for Chrome 54.
 */
const MIN_WEBVIEW_CHROME_VERSION = 80;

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
