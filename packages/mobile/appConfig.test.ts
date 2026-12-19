import { expect, test } from "vite-plus/test";
import config from "./app.config.js";
import uiLanguages from "../web/src/l10n/languages.json";

test("iOS declares every shipped language and alias, in iOS's codes", () => {
    const localizations: string[] = config.ios.infoPlist.CFBundleLocalizations;
    expect(localizations).toContain("en");
    expect(localizations).toContain("zh-Hans"); // zh-CN in Apple's code
    expect(localizations).not.toContain("zh-CN");
    expect(localizations).not.toContain("in"); // Android's old code; iOS uses id
    expect(localizations).toEqual(expect.arrayContaining(["fa-AF", "ps-AF", "zh"]));
    const others = uiLanguages.languages.map(({ tag }) => tag).filter((tag) => tag !== "zh-CN");
    expect(localizations).toEqual(expect.arrayContaining(others));
});
