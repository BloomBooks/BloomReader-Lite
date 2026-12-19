import type { BookMeta } from "@shared/books/bookMeta";
import { describe, expect, test, vi } from "vite-plus/test";
import {
    applicationOpened,
    appStateEvent,
    bloomPlayerAnalytics,
    downloadBook,
    installAttributed,
    lifecycleEvents,
} from "./events";

const current = { version: "0.2.0", build: "7" };

describe("lifecycleEvents", () => {
    test("the first start sends Application Installed", () => {
        expect(lifecycleEvents(null, current)).toEqual([
            ["Application Installed", { version: "0.2.0", build: "7" }],
        ]);
    });

    test.each([
        ["version", { version: "0.1.0", build: "7" }],
        ["build", { version: "0.2.0", build: "6" }],
    ])("a start with another %s sends Application Updated", (_, previous) => {
        expect(lifecycleEvents(previous, current)).toEqual([
            [
                "Application Updated",
                {
                    previous_version: previous.version,
                    previous_build: previous.build,
                    version: "0.2.0",
                    build: "7",
                },
            ],
        ]);
    });

    test("a start of the same version and build sends none", () => {
        expect(lifecycleEvents({ ...current }, current)).toEqual([]);
    });
});

test("Application Opened gives the version and build when the app starts, and only from_background on a return", () => {
    expect(applicationOpened(false, current)).toEqual([
        "Application Opened",
        { from_background: false, version: "0.2.0", build: "7" },
    ]);
    expect(applicationOpened(true, current)).toEqual(["Application Opened", { from_background: true }]);
});

test.each([
    ["active", "background", "Application Backgrounded"],
    ["background", "active", "Application Opened"],
    ["unknown", "active", undefined],
    ["background", "background", undefined],
    ["active", "active", undefined],
])("the app going from %s to %s sends %s", (previous, next, event) => {
    expect(appStateEvent(previous, next, current)?.[0]).toBe(event);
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

describe("bloomPlayerAnalytics", () => {
    test("reads sendAnalytics as an event to send now", () => {
        const params = { title: "Moon", possiblePoints: 2 };
        expect(bloomPlayerAnalytics({ messageType: "sendAnalytics", event: "comprehension", params })).toEqual({
            kind: "send",
            event: "comprehension",
            params,
        });
    });

    test("reads updateBookProgressReport as the progress report", () => {
        expect(
            bloomPlayerAnalytics({
                messageType: "updateBookProgressReport",
                event: "Pages Read",
                params: { audioPages: 3 },
            })
        ).toEqual({ kind: "progress", event: "Pages Read", params: { audioPages: 3 } });
    });

    test("gives a copy of the params, which the app may change", () => {
        const params = { a: 1 };
        const read = bloomPlayerAnalytics({ messageType: "sendAnalytics", event: "e", params });
        expect(read?.params).not.toBe(params);
    });

    test.each([
        [{ messageType: "sendAnalytics", params: {} }],
        [{ messageType: "sendAnalytics", event: "e" }],
        [{ messageType: "updateBookProgressReport", event: "e", params: null }],
        [{ messageType: "updateBookProgressReport", event: "e", params: [1] }],
    ])("logs and drops %j", (data) => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        expect(bloomPlayerAnalytics(data)).toBeUndefined();
        expect(warn).toHaveBeenCalledOnce();
        warn.mockRestore();
    });

    test.each([[{ messageType: "backButtonClicked" }], ["text"], [null]])("ignores %j", (data) => {
        expect(bloomPlayerAnalytics(data)).toBeUndefined();
    });
});
