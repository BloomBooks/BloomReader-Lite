import { expect, test } from "vite-plus/test";
import { haveCurrentWebView } from "./webViewVersion";

const webView = (chrome: string) =>
    `Mozilla/5.0 (Linux; Android 11; moto g(8) power Build/RPES31.Q4U-47-35-12; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/${chrome} Mobile Safari/537.36`;

test.each([
    [webView("80.0.3987.99"), true],
    [webView("79.0.3945.136"), false],
    [webView("69.0.3497.100"), false],
    [webView("54.0.2840.85"), false],
    [webView("131.0.6778.39"), true],
    [webView("53.0.2785.124"), false],
    [webView("44.0.2403.119"), false],
    // Not Android's System WebView: Chrome itself has no "; wv)".
    [
        "Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
        false,
    ],
    // A System WebView with no Chrome version.
    ["Mozilla/5.0 (Linux; Android 4.4; Nexus 5; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0", false],
])("%s is new enough: %s", (userAgent, current) => {
    expect(haveCurrentWebView(userAgent)).toBe(current);
});
