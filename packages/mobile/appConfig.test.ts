import { expect, test } from "vite-plus/test";
import config from "./app.config.js";

test("iOS declares every shipped language and alias, in iOS's codes", () => {
    expect(config.ios.infoPlist.CFBundleLocalizations).toEqual(
        ["en", "bn", "es", "fr", "hi", "id", "mam", "my", "pbu", "prs", "pt", "quc", "ru", "sw", "vi", "zh-Hans"].concat(
            ["fa-AF", "ps", "zh"],
        ),
    );
});

test("until the release, the app is called BR Preview", () => {
    expect(config.name).toBe("BR Preview");
});
