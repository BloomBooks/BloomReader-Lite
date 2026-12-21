import { expect, test } from "vite-plus/test";
import config, { getAppNameLocales } from "./app.config.js";

test("iOS declares every shipped language and alias, in iOS's codes", () => {
    expect(config.ios.infoPlist.CFBundleLocalizations).toEqual(
        ["en", "bn", "es", "fr", "hi", "id", "mam", "my", "pbu", "prs", "pt", "quc", "ru", "sw", "vi", "zh-Hans"].concat(
            ["fa-AF", "ps", "zh"],
        ),
    );
});

test("until the release, the app is called BR Preview in every language", () => {
    expect(config.name).toBe("BR Preview");
    expect(config.locales).toBeUndefined();
    expect(getAppNameLocales("BR Preview", "")).toBeUndefined();
});

test("once it is called Bloom Reader, each language that translates the name gets the existing Bloom Reader's, its aliases too", () => {
    const name = (appName: string) => ({ android: { app_name: `${appName} (Dev)` } });
    expect(getAppNameLocales("Bloom Reader", " (Dev)")).toEqual({
        bn: name("ব্লুম পাঠক"),
        hi: name("ब्लूम पुस्तक"),
        my: name("ဘလွန်းဖတ်စာ"),
        pbu: name("د بلوم لوستونکی"),
        ps: name("د بلوم لوستونکی"),
        prs: name("كتاب بلوم"),
        "fa-AF": name("كتاب بلوم"),
        ru: name("Bloom Ридер"),
        "zh-Hans": name("Bloom阅读器"),
        zh: name("Bloom阅读器"),
    });
});
