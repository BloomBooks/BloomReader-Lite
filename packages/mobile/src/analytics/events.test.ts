import type { BookMeta } from "bloom-reader-shared/books/bookMeta";
import { describe, expect, test } from "vite-plus/test";
import {
    applicationLaunched,
    appStateEvent,
    downloadBook,
    installAttributed,
    lifecycleEvent,
} from "./events";

const current = { version: "0.2.0", build: "7" };

describe("lifecycleEvent", () => {
    test("the first start sends Application Installed", () => {
        expect(lifecycleEvent(null, current)).toEqual(["Application Installed", { version: "0.2.0", build: "7" }]);
    });

    test.each([
        ["version", { version: "0.1.0", build: "7" }],
        ["build", { version: "0.2.0", build: "6" }],
    ])("a start with another %s sends Application Updated", (_, previous) => {
        expect(lifecycleEvent(previous, current)).toEqual([
            "Application Updated",
            {
                previous_version: previous.version,
                previous_build: previous.build,
                version: "0.2.0",
                build: "7",
            },
        ]);
    });

    test("a start of the same version and build sends none", () => {
        expect(lifecycleEvent({ ...current }, current)).toBeUndefined();
    });
});

test("Application Opened gives the version and build when the app starts, and only from_background on a return", () => {
    expect(applicationLaunched(current)).toEqual([
        "Application Opened",
        { from_background: false, version: "0.2.0", build: "7" },
    ]);
    expect(appStateEvent("background", "active")).toEqual(["Application Opened", { from_background: true }]);
});

test.each([
    ["active", "background", "Application Backgrounded"],
    ["background", "active", "Application Opened"],
    ["unknown", "active", undefined],
    ["background", "background", undefined],
    ["active", "active", undefined],
])("the app going from %s to %s sends %s", (previous, next, event) => {
    expect(appStateEvent(previous, next)?.[0]).toBe(event);
});

test.each([
    ["com.android.vending", "com.android.vending"],
    [null, "unknown"],
    ["", "unknown"],
    [undefined, "unknown"],
])("Install Attributed names the installer %s as %s", (installer, named) => {
    expect(installAttributed(installer)).toEqual([
        "Install Attributed",
        { provider: "getInstallerPackageName", installer: named },
    ]);
});

describe("downloadBook", () => {
    const meta: BookMeta = {
        title: "The Moon and the Cap",
        allTitles: {},
        bloomdVersion: 1,
        brandingProjectName: "Default",
        bookInstanceId: "a1b2",
        originalTitle: "La lune",
        publisher: "SIL",
        originalPublisher: "Pratham",
    };

    test("names the book from meta.json, and the book's id and language from the page that asked for it", () => {
        const page = "https://alpha.bloomlibrary.org/app-hosted-v1/language:af/book/FONq0aa85h?lang=af";
        expect(downloadBook(meta, page)).toEqual([
            "Download Book",
            {
                bookInstanceId: "a1b2",
                title: "The Moon and the Cap",
                originalTitle: "La lune",
                brandingProjectName: "Default",
                publisher: "SIL",
                originalPublisher: "Pratham",
                bookDbId: "FONq0aa85h",
                lang: "af",
                downloadSourceUrl: page,
            },
        ]);
    });

    test("gives empty text for what meta.json and the page do not say", () => {
        const [, properties] = downloadBook({ title: "T", allTitles: {}, bloomdVersion: 0 }, "");
        expect(properties).toEqual({
            bookInstanceId: "",
            title: "T",
            originalTitle: "",
            brandingProjectName: "",
            publisher: "",
            originalPublisher: "",
            bookDbId: "",
            lang: "",
            downloadSourceUrl: "",
        });
    });

    test.each([
        ["https://bloomlibrary.org/book/abc", "abc", ""],
        ["https://bloomlibrary.org/book/abc?x=1&lang=fr-CA", "abc", "fr-CA"],
        ["https://bloomlibrary.org/book?lang=en/x", "", "en/x"],
    ])("reads %s as book %s in language %s, as the existing Bloom Reader does", (page, bookDbId, lang) => {
        const [, properties] = downloadBook(meta, page);
        expect(properties).toMatchObject({ bookDbId, lang });
    });
});
