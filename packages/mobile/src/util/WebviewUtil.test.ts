import { parse } from "acorn";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import { describe, expect, test, vi } from "vite-plus/test";
import { createWebViewPageTransport, webViewDeliveryScript } from "bloom-reader-shared/bridge/webView";
import * as WebviewUtil from "./WebviewUtil";

const token = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
/** A message as the app's own pages send it. */
const wrapped = (message: string) => JSON.stringify({ bridgeToken: token, message });

const appScript = WebviewUtil.appScript(token);
const libraryScript = WebviewUtil.libraryScript("android");

/** The origins of the app's own pages on each platform, and one of another site. */
const ANDROID_APP = "https://appassets.androidplatform.net";
const IOS_APP = "bloomreader://app";
const REMOTE = "https://alpha.bloomlibrary.org";

const MODERN_BUILD = "https://appassets.androidplatform.net/www/index-D10Z3_mn.js";

/**
 * A page's window, as far as the injected scripts use it, in the WebView that the script goes into, before the script
 * has run in it.
 */
function fakePageWithoutBridge(
    origin: string,
    script = origin === REMOTE ? libraryScript : appScript
) {
    const received: string[] = [];
    const ownPostMessage = (_data: unknown) => {};
    // The page's event listeners, by event type.
    const listeners = new Map<string, (event: unknown) => void>();
    const window = {
        addEventListener: (type: string, listener: (event: unknown) => void) => {
            listeners.set(type, listener);
        },
        location: { origin },
        ReactNativeWebView: {
            postMessage: (message: unknown) => {
                if (typeof message !== "string") {
                    throw new TypeError("conversion failure"); // as react-native-webview does
                }
                received.push(message);
            },
        },
        postMessage: ownPostMessage,
        bloomReaderPostToNative: undefined as ((message: string) => void) | undefined,
        __vite_is_modern_browser: undefined as boolean | undefined,
        ParentProxy: undefined as
            | { postMessage: (data: string) => void }
            | undefined,
    };
    const ownConsole = { log: () => {} };
    // The page's script elements that load its modern build, which the scripts look for by this selector.
    const document = {
        readyState: "loading",
        querySelectorAll: (selector: string) =>
            selector === 'script[type="module"][src]' ? [{ src: MODERN_BUILD }] : [],
    };
    const context = vm.createContext({ window, document, console: ownConsole });
    const runBridgeScript = () => vm.runInContext(script, context);
    return { window, document, context, received, ownPostMessage, ownConsole, listeners, runBridgeScript };
}

/** A page's window, as far as the injected scripts use it, in the WebView that the script goes into. */
function fakePage(origin: string, script?: string) {
    const page = fakePageWithoutBridge(origin, script);
    // The WebView runs this before the page's content loads.
    page.runBridgeScript();
    return page;
}

describe("the script injected before a page loads", () => {
    test("the app's page gets a function that posts a message to native unchanged, and keeps its own postMessage", () => {
        const page = fakePage(ANDROID_APP);
        const message = JSON.stringify({ kind: "request", id: "1", method: "getBookCollection" });
        page.window.bloomReaderPostToNative?.(message);
        expect(page.received).toEqual([wrapped(message)]);
        expect(page.window.postMessage).toBe(page.ownPostMessage);
    });

    test.each([ANDROID_APP, IOS_APP])("a console message from the app's page on %s reaches native with the token", (origin) => {
        const page = fakePage(origin);
        (page.context.console as unknown as Console).warn("hi");
        expect(page.received).toHaveLength(1);
        const { bridgeToken, message } = JSON.parse(page.received[0]);
        expect(bridgeToken).toBe(token);
        expect(JSON.parse(message)).toMatchObject({
            kind: "event",
            method: "consoleLog",
            params: { logLevel: "warn", message: "hi" },
        });
    });

    test("an error that the app's page does not catch reaches native as a console error", () => {
        const page = fakePage(ANDROID_APP);
        // Made in the page's own realm, as the page's errors are.
        const error = vm.runInContext('const e = new TypeError("x is undefined"); e.stack = "at read (book.js:1)"; e', page.context);
        page.listeners.get("error")!({ error, message: "Uncaught TypeError: x is undefined" });
        const { message } = JSON.parse(page.received[0]);
        expect(JSON.parse(message)).toMatchObject({
            method: "consoleLog",
            params: { logLevel: "error", message: "Uncaught error: TypeError: x is undefined\nat read (book.js:1)" },
        });
    });

    describe("an error in the page's modern build", () => {
        const MODERN_TEST =
            'data:text/javascript,"index-Q66j7-3P.js";if(!import.meta.resolve)throw Error("import.meta.resolve not supported")';
        const fail = (page: ReturnType<typeof fakePage>, filename: string) =>
            page.listeners.get("error")!({ error: null, message: "Unexpected token ?", filename });
        /** The page's load event, by which @vitejs/plugin-legacy has set its variable if the modern build can run. */
        const load = (page: ReturnType<typeof fakePage>, canRunModernBuild: boolean) => {
            if (canRunModernBuild) page.window.__vite_is_modern_browser = true;
            page.document.readyState = "complete";
            page.listeners.get("load")?.({});
        };

        test.each([MODERN_TEST, MODERN_BUILD])("does not reach native from a WebView too old for that build (%s)", (file) => {
            const page = fakePage(ANDROID_APP);
            fail(page, file);
            load(page, false);
            expect(page.received).toEqual([]);
        });

        test("reaches native from a WebView that can run that build", () => {
            const page = fakePage(ANDROID_APP);
            fail(page, MODERN_BUILD);
            load(page, true);
            expect(page.received).toHaveLength(1);
        });

        test("reaches native at once after the page has loaded", () => {
            const page = fakePage(ANDROID_APP);
            load(page, true);
            fail(page, MODERN_BUILD);
            expect(page.received).toHaveLength(1);
        });

        test("is told from an error in the legacy build, which reaches native from an old WebView", () => {
            const page = fakePage(ANDROID_APP);
            fail(page, "https://appassets.androidplatform.net/www/index-legacy.js");
            expect(page.received).toHaveLength(1);
        });

        test("is recognized by what @vitejs/plugin-legacy writes into the page", () => {
            const plugin = readFileSync(createRequire(import.meta.url).resolve("@vitejs/plugin-legacy"), "utf8");
            expect(plugin).toContain('"__vite_is_modern_browser"');
            expect(plugin).toContain("`data:text/javascript,");
            expect(plugin).toContain("if(!import.meta.resolve)");
        });
    });

    test("an Error that the page logs after its message reaches native as its text, not as {}", () => {
        const page = fakePage(ANDROID_APP);
        const error = vm.runInContext('const e = new Error("play failed"); e.stack = "at play (player.js:1)"; e', page.context);
        (page.context.console as unknown as Console).error("Video play failed", error);
        const { message } = JSON.parse(page.received[0]);
        expect(JSON.parse(message).params.optionalParams).toEqual(["Error: play failed\nat play (player.js:1)"]);
    });

    test("an error event without an error object reaches native with its message", () => {
        const page = fakePage(ANDROID_APP);
        page.listeners.get("error")!({ error: null, message: "Script error." });
        const { message } = JSON.parse(page.received[0]);
        expect(JSON.parse(message).params.message).toBe("Uncaught error: Script error.");
    });

    test("a promise rejection that the app's page does not handle reaches native as a console error", () => {
        const page = fakePage(ANDROID_APP);
        page.listeners.get("unhandledrejection")!({ reason: "offline" });
        const { message } = JSON.parse(page.received[0]);
        expect(JSON.parse(message).params).toMatchObject({
            logLevel: "error",
            message: "Unhandled promise rejection: offline",
        });
    });

    test("a remote page gets no error listeners from the app", () => {
        expect(fakePage(REMOTE).listeners.size).toBe(0);
    });

    test("the app's page cannot read the token from its window", () => {
        const page = fakePage(ANDROID_APP);
        const globals = Object.getOwnPropertyNames(page.context).map((name) =>
            String((page.context as Record<string, unknown>)[name])
        );
        expect(globals.join("\n")).not.toContain(token);
        expect(JSON.stringify(page.window)).not.toContain(token);
    });

    test("Bloom Library's go_home reaches native as a request for showBookList", () => {
        const page = fakePage(REMOTE);
        page.window.ParentProxy?.postMessage("go_home");
        expect(page.received).toHaveLength(1);
        // A remote page's messages carry no token.
        expect(JSON.parse(page.received[0])).toEqual({
            kind: "request",
            id: expect.any(String),
            method: "showBookList",
        });
    });

    test("Bloom Library's close_keyboard reaches native as a request for closeKeyboard", () => {
        const page = fakePage(REMOTE);
        page.window.ParentProxy?.postMessage("close_keyboard");
        expect(JSON.parse(page.received[0])).toEqual({
            kind: "request",
            id: expect.any(String),
            method: "closeKeyboard",
        });
    });

    test("on iOS, Bloom Library's close_keyboard takes the focus from its field, which hides the keyboard", () => {
        const page = fakePage(REMOTE, WebviewUtil.libraryScript("ios"));
        const blur = vi.fn();
        Object.assign(page.document, { activeElement: { blur } });
        page.window.ParentProxy?.postMessage("close_keyboard");
        expect(blur).toHaveBeenCalledOnce();
        expect(page.received).toEqual([]);
        // Any other message goes as on Android.
        page.window.ParentProxy?.postMessage("go_home");
        expect(JSON.parse(page.received[0])).toMatchObject({ method: "showBookList" });
    });

    test("any other message from Bloom Library reaches native as it came", () => {
        const page = fakePage(REMOTE);
        page.window.ParentProxy?.postMessage("something_else");
        expect(page.received).toEqual([
            JSON.stringify({ messageType: "something_else" }),
        ]);
    });

    test("the app's page does not get the object that Bloom Library uses, which Bloom Player in its frame would post to", () => {
        expect(fakePage(ANDROID_APP).window.ParentProxy).toBeUndefined();
    });

    test("a remote page keeps its own postMessage and console", () => {
        const page = fakePage(REMOTE);
        expect(page.window.postMessage).toBe(page.ownPostMessage);
        expect(page.context.console).toBe(page.ownConsole);
    });

    test("Bloom Library's script does not hold the token", () => {
        expect(libraryScript).not.toContain(token);
        expect(libraryScript).not.toContain("bridgeToken");
    });

    test("a remote page in the app's WebView gets neither the bridge nor ParentProxy", () => {
        const page = fakePage(REMOTE, appScript);
        expect(page.window.ParentProxy).toBeUndefined();
        expect(page.window.postMessage).toBe(page.ownPostMessage);
        expect(page.context.console).toBe(page.ownConsole);
    });
});

describe("on a WebView that runs the bridge script only after the page has loaded", () => {
    test("the page's messages wait for the script, then reach native in order", () => {
        const page = fakePageWithoutBridge(ANDROID_APP);
        const transport = createWebViewPageTransport(page.window);
        transport.send("first");
        transport.send("second");
        expect(page.received).toEqual([]);

        page.runBridgeScript();
        expect(page.received).toEqual([wrapped("first"), wrapped("second")]);

        transport.send("third");
        expect(page.received).toEqual([wrapped("first"), wrapped("second"), wrapped("third")]);
    });

    test("running the script again in a page that has it changes nothing", () => {
        const page = fakePage(ANDROID_APP);
        const transport = createWebViewPageTransport(page.window);
        page.runBridgeScript();
        expect(page.window.bloomReaderPostToNative).toBeUndefined();
        transport.send("hello");
        expect(page.received).toEqual([wrapped("hello")]);
    });

    test("where the script ran first, the page's messages go at once", () => {
        const page = fakePage(ANDROID_APP);
        createWebViewPageTransport(page.window).send("hello");
        expect(page.received).toEqual([wrapped("hello")]);
    });
});

describe("the scripts that the app injects into the WebView", () => {
    // Android System WebView Chrome 54, the oldest that the app supports, parses ES2016 and nothing newer.
    test.each([
        ["the bridge script", appScript],
        ["the library script", libraryScript],
        ["the library script on iOS", WebviewUtil.libraryScript("ios")],
        ["the delivery script", webViewDeliveryScript(JSON.stringify({ kind: "event" }))],
    ])("%s parses as ES2016", (_name, script) => {
        expect(() => parse(script, { ecmaVersion: 2016 })).not.toThrow();
    });
});
