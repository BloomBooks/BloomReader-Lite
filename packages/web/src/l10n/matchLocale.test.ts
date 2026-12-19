import { expect, test } from "vite-plus/test";
import { chooseUiLanguage } from "./messages";

test.each([
    [["fr-CA"], "fr"],
    [["fr"], "fr"],
    [["es-419"], "es"],
    [["pt-BR"], "pt"],
    [["in"], "id"],
    [["in-ID"], "id"],
    [["fa-AF"], "prs"],
    [["ps-AF"], "pbu"],
    [["zh-TW"], "zh-CN"],
    [["ZH-cn"], "zh-CN"],
    [["de-DE", "fr-FR"], "fr"],
    [["fr-FR", "es"], "fr"],
    [["fa-IR"], "en"],
    [["xyz"], "en"],
    [[], "en"],
])("%j → %s", (requested, expected) => {
    expect(chooseUiLanguage(requested)).toBe(expected);
});
