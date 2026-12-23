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

test("iOS offers the app for each kind of file that Android does, apart from the generic ones, and gives it a copy", () => {
    const { UTExportedTypeDeclarations, CFBundleDocumentTypes, LSSupportsOpeningDocumentsInPlace } = config.ios.infoPlist;
    const androidPatterns = JSON.stringify(config.android.intentFilters);
    const endings = UTExportedTypeDeclarations.flatMap((type) => type.UTTypeTagSpecification["public.filename-extension"]);
    expect(endings).toEqual(["bloompub", "bloomd", "bloomshelf", "bloombundle"]);
    for (const ending of endings) expect(androidPatterns).toContain(`.${ending}"`);
    // Each type that the app declares is one that it opens.
    expect(CFBundleDocumentTypes.flatMap((type) => type.LSItemContentTypes)).toEqual(
        UTExportedTypeDeclarations.map((type) => type.UTTypeIdentifier),
    );
    expect(LSSupportsOpeningDocumentsInPlace).toBe(false);
});
