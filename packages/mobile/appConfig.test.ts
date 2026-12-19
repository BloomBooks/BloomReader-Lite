import { expect, test } from "vite-plus/test";
import config from "./app.config.js";

test("iOS declares every shipped language and alias, in iOS's codes", () => {
    expect(config.ios.infoPlist.CFBundleLocalizations).toEqual(
        ["en", "bn", "es", "fr", "hi", "id", "mam", "my", "pbu", "prs", "pt", "quc", "ru", "sw", "vi", "zh-Hans"].concat(
            ["fa-AF", "ps-AF", "zh"],
        ),
    );
});
