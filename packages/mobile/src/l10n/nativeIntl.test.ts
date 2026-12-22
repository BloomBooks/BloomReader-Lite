import { expect, test, vi } from "vite-plus/test";

const { locales } = vi.hoisted(() => ({ locales: [] as { languageTag: string }[] }));
vi.mock("expo-localization", () => ({ getLocales: () => locales }));

const { nativeIntl } = await import("./nativeIntl");

test("follows the device's languages past the first that the app lacks, as Android does", () => {
    locales.splice(0, locales.length, { languageTag: "xx-YY" }, { languageTag: "fr-CA" }, { languageTag: "es" });
    expect(nativeIntl().locale).toBe("fr");
    expect(nativeIntl().formatMessage({ id: "restart" })).toBe("Redémarrer");
});

test("is English when the app has none of the device's languages", () => {
    expect(nativeIntl(["xx", "yy-ZZ"]).locale).toBe("en");
});
