import { parse } from "acorn";
import vm from "node:vm";
import { describe, expect, test } from "vite-plus/test";
import { createWebViewPageTransport, webViewDeliveryScript } from "bloom-reader-shared/bridge/webView";
import { WebviewUtil } from "./WebviewUtil";

const token = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
/** A message as the app's own pages send it. */
const wrapped = (message: string) => JSON.stringify({ bridgeToken: token, message });

const appScript = WebviewUtil.appScript(token);
const libraryScript = WebviewUtil.libraryScript();

const MODERN_BUILD = "https://appassets.androidplatform.net/www/index-D10Z3_mn.js";

/**
 * A page's window, as far as the injected scripts use it, in the WebView that the script goes into, before the script
 * has run in it.
 */
function fakePageWithoutBridge(
    protocol: string,
    script = protocol === "file:" ? appScript : libraryScript
) {
    const received: string[] = [];
    const ownPostMessage = (_data: unknown) => {};
    // The page's event listeners, by event type.
    const listeners = new Map<string, (event: unknown) => void>();
    const window = {
        addEventListener: (type: string, listener: (event: unknown) => void) => {
            listeners.set(type, listener);
        },
        location: { protocol },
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
        ParentProxy: undefined as
            | { postMessage: (data: string) => void }
            | undefined,
    };
    const ownConsole = { log: () => {} };
    // The page's script elements that load its modern build, which the scripts look for by this selector.
    const document = {
        querySelectorAll: (selector: string) =>
            selector === 'script[type="module"][src]' ? [{ src: MODERN_BUILD }] : [],
    };
    const context = vm.createContext({ window, document, console: ownConsole });
    const runBridgeScript = () => vm.runInContext(script, context);
    return { window, context, received, ownPostMessage, ownConsole, listeners, runBridgeScript };
}

/** A page's window, as far as the injected scripts use it, in the WebView that the script goes into. */
function fakePage(protocol: string, script?: string) {
    const page = fakePageWithoutBridge(protocol, script);
    // The WebView runs this before the page's content loads.
    page.runBridgeScript();
    return page;
}

describe("the script injected before a page loads", () => {
    test("the app's page gets a function that posts a message to native unchanged, and keeps its own postMessage", () => {
        const page = fakePage("file:");
        const message = JSON.stringify({ kind: "request", id: "1", method: "getBookCollection" });
        page.window.bloomReaderPostToNative?.(message);
        expect(page.received).toEqual([wrapped(message)]);
        expect(page.window.postMessage).toBe(page.ownPostMessage);
    });

    test("a console message from the app's page reaches native with the token", () => {
        const page = fakePage("file:");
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
        const page = fakePage("file:");
        // Made in the page's own realm, as the page's errors are.
        const error = vm.runInContext('const e = new TypeError("x is undefined"); e.stack = "at read (book.js:1)"; e', page.context);
        page.listeners.get("error")!({ error, message: "Uncaught TypeError: x is undefined" });
        const { message } = JSON.parse(page.received[0]);
        expect(JSON.parse(message)).toMatchObject({
            method: "consoleLog",
            params: { logLevel: "error", message: "Uncaught error: TypeError: x is undefined\nat read (book.js:1)" },
        });
    });

    describe("on a WebView too old for the page's modern build", () => {
        const errorEvent = (page: ReturnType<typeof fakePage>, script: string, filename: string) => {
            // Made in the page's own realm, as the page's errors are.
            const error = vm.runInContext(script, page.context);
            page.listeners.get("error")!({ error, message: String(error), filename });
            return page.received;
        };
        const parseError = (name: string) => `var e = new ${name}("Unexpected token ?"); e.stack = "${name}: Unexpected token ?"; e`;
        const thrown = 'var e = new SyntaxError("bad JSON"); e.stack = "SyntaxError: bad JSON\\n    at JSON.parse (<anonymous>)"; e';

        test.each(["", '"index-Q66j7-3P.js";'])("the error of a test for a modern browser (%s) does not reach native", (name) => {
            const script = `data:text/javascript,${name}if(!import.meta.resolve)throw Error("import.meta.resolve not supported")`;
            expect(errorEvent(fakePage("file:"), parseError("Error"), script)).toEqual([]);
        });

        test("the error of parsing the modern build does not reach native", () => {
            expect(errorEvent(fakePage("file:"), parseError("SyntaxError"), MODERN_BUILD)).toEqual([]);
        });

        test.each([
            ["an error of parsing another file", parseError("SyntaxError"), "https://appassets.androidplatform.net/www/index-legacy.js"],
            ["a SyntaxError that the modern build throws as it runs", thrown, MODERN_BUILD],
            ["any other error of the modern build", parseError("TypeError"), MODERN_BUILD],
        ])("%s still reaches native", (_name, script, filename) => {
            expect(errorEvent(fakePage("file:"), script, filename)).toHaveLength(1);
        });
    });

    test("an Error that the page logs after its message reaches native as its text, not as {}", () => {
        const page = fakePage("file:");
        const error = vm.runInContext('const e = new Error("play failed"); e.stack = "at play (player.js:1)"; e', page.context);
        (page.context.console as unknown as Console).error("Video play failed", error);
        const { message } = JSON.parse(page.received[0]);
        expect(JSON.parse(message).params.optionalParams).toEqual(["Error: play failed\nat play (player.js:1)"]);
    });

    test("an error event without an error object reaches native with its message", () => {
        const page = fakePage("file:");
        page.listeners.get("error")!({ error: null, message: "Script error." });
        const { message } = JSON.parse(page.received[0]);
        expect(JSON.parse(message).params.message).toBe("Uncaught error: Script error.");
    });

    test("a promise rejection that the app's page does not handle reaches native as a console error", () => {
        const page = fakePage("file:");
        page.listeners.get("unhandledrejection")!({ reason: "offline" });
        const { message } = JSON.parse(page.received[0]);
        expect(JSON.parse(message).params).toMatchObject({
            logLevel: "error",
            message: "Unhandled promise rejection: offline",
        });
    });

    test("a remote page gets no error listeners from the app", () => {
        expect(fakePage("https:").listeners.size).toBe(0);
    });

    test("the app's page cannot read the token from its window", () => {
        const page = fakePage("file:");
        const globals = Object.getOwnPropertyNames(page.context).map((name) =>
            String((page.context as Record<string, unknown>)[name])
        );
        expect(globals.join("\n")).not.toContain(token);
        expect(JSON.stringify(page.window)).not.toContain(token);
    });

    test("Bloom Library's go_home reaches native as a request for showBookList", () => {
        const page = fakePage("https:");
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
        const page = fakePage("https:");
        page.window.ParentProxy?.postMessage("close_keyboard");
        expect(JSON.parse(page.received[0])).toEqual({
            kind: "request",
            id: expect.any(String),
            method: "closeKeyboard",
        });
    });

    test("any other message from Bloom Library reaches native as it came", () => {
        const page = fakePage("https:");
        page.window.ParentProxy?.postMessage("something_else");
        expect(page.received).toEqual([
            JSON.stringify({ messageType: "something_else" }),
        ]);
    });

    test("the app's page does not get the object that Bloom Library uses, which Bloom Player in its frame would post to", () => {
        expect(fakePage("file:").window.ParentProxy).toBeUndefined();
    });

    test("a remote page keeps its own postMessage and console", () => {
        const page = fakePage("https:");
        expect(page.window.postMessage).toBe(page.ownPostMessage);
        expect(page.context.console).toBe(page.ownConsole);
    });

    test("Bloom Library's script does not hold the token", () => {
        expect(libraryScript).not.toContain(token);
        expect(libraryScript).not.toContain("bridgeToken");
    });

    test("a remote page in the app's WebView gets neither the bridge nor ParentProxy", () => {
        const page = fakePage("https:", appScript);
        expect(page.window.ParentProxy).toBeUndefined();
        expect(page.window.postMessage).toBe(page.ownPostMessage);
        expect(page.context.console).toBe(page.ownConsole);
    });
});

describe("on a WebView that runs the bridge script only after the page has loaded", () => {
    test("the page's messages wait for the script, then reach native in order", () => {
        const page = fakePageWithoutBridge("file:");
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
        const page = fakePage("file:");
        const transport = createWebViewPageTransport(page.window);
        page.runBridgeScript();
        expect(page.window.bloomReaderPostToNative).toBeUndefined();
        transport.send("hello");
        expect(page.received).toEqual([wrapped("hello")]);
    });

    test("where the script ran first, the page's messages go at once", () => {
        const page = fakePage("file:");
        createWebViewPageTransport(page.window).send("hello");
        expect(page.received).toEqual([wrapped("hello")]);
    });
});

describe("the scripts that the app injects into the WebView", () => {
    // Android System WebView Chrome 54, the oldest that the app supports, parses ES2016 and nothing newer.
    test.each([
        ["the bridge script", appScript],
        ["the library script", libraryScript],
        ["the delivery script", webViewDeliveryScript(JSON.stringify({ kind: "event" }))],
    ])("%s parses as ES2016", (_name, script) => {
        expect(() => parse(script, { ecmaVersion: 2016 })).not.toThrow();
    });
});
