import vm from "node:vm";
import { describe, expect, test } from "vite-plus/test";
import { WebviewUtil } from "./WebviewUtil";

const token = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
/** A message as the app's own pages send it. */
const wrapped = (message: string) => JSON.stringify({ bridgeToken: token, message });

/** A page's window, as far as the injected scripts use it. */
function fakePage(protocol: string) {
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
        bloomReaderPostToNative: undefined as ((data: unknown) => void) | undefined,
        ParentProxy: undefined as
            | { postMessage: (data: string) => void }
            | undefined,
    };
    const ownConsole = { log: () => {} };
    const context = { window, console: ownConsole };
    // The WebView runs this before the page's content loads.
    vm.runInNewContext(WebviewUtil.beforeContentLoaded(token), context);
    return { window, context, received, ownPostMessage, ownConsole, listeners };
}

describe("the script injected before a page loads", () => {
    test("a string message from the app's page reaches native unchanged", () => {
        const page = fakePage("file:");
        const message = JSON.stringify({ kind: "request", id: "1", method: "getBookCollection" });
        // SPIKE (player frame): the page's transport posts with the function that the script gives it.
        page.window.bloomReaderPostToNative?.(message);
        expect(page.window.postMessage).toBe(page.ownPostMessage);
        expect(page.received).toEqual([wrapped(message)]);
    });

    test("an object message from the app's page reaches native as JSON", () => {
        const page = fakePage("file:");
        const message = { messageType: "backButtonClicked" };
        page.window.bloomReaderPostToNative?.(message);
        expect(page.received).toEqual([wrapped(JSON.stringify(message))]);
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

    test("any other message from Bloom Library reaches native as it came", () => {
        const page = fakePage("https:");
        page.window.ParentProxy?.postMessage("something_else");
        expect(page.received).toEqual([
            JSON.stringify({ messageType: "something_else" }),
        ]);
    });

    test("Bloom Player does not get the object that Bloom Library uses", () => {
        expect(fakePage("file:").window.ParentProxy).toBeUndefined();
    });

    test("a remote page keeps its own postMessage and console", () => {
        const page = fakePage("https:");
        expect(page.window.postMessage).toBe(page.ownPostMessage);
        expect(page.context.console).toBe(page.ownConsole);
    });
});
