import { expect, test } from "vite-plus/test";
import { nativeMessages } from "./nativeMessages.ts";

const xml: Record<string, string> = {
    en: `<resources>
    <string name="need_newer_webview">In order to use this app, you will need to update the <a href="https://play.google.com/store/apps/details?id=com.google.android.webview">Android System WebView</a> from the Google Play Store and then restart the app.</string>
    <string name="restart">Restart</string>
    <string name="get_more_books">Get more books</string>
</resources>`,
    fr: `<resources>
    <string name="restart">Redémarrer</string>
</resources>`,
};
const newStrings = {
    "app.startup.failed": { message: "Bloom Reader could not start." },
    "app.bookList.talkingBook": { message: "Talking Book" },
};

test("each language gets the native screens' messages that it has, with their links, and English has the app's own", () => {
    expect(nativeMessages(["fr", "sw"], (tag) => xml[tag], newStrings)).toEqual({
        en: {
            need_newer_webview:
                "In order to use this app, you will need to update the <a>Android System WebView</a> from the Google Play Store and then restart the app.",
            restart: "Restart",
            "app.startup.failed": "Bloom Reader could not start.",
        },
        fr: { restart: "Redémarrer" },
        sw: {},
    });
});
