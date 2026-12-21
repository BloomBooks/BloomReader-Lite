import vm from "node:vm";
import { describe, expect, test } from "vite-plus/test";
import { WebviewUtil } from "./WebviewUtil";

const token = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
/** A message as the app's own pages send it. */
const wrapped = (message: string) => JSON.stringify({ bridgeToken: token, message });

const appScript = WebviewUtil.appScript(token);
const libraryScript = WebviewUtil.libraryScript();

/** A page's window, as far as the injected scripts use it, in the WebView that the script goes into. */
function fakePage(protocol: string, script = protocol === "file:" ? appScript : libraryScript) {
    const received: string[] = [];
    const ownPostMessage = (_data: unknown) => {};
    const window = {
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
        ParentProxy: undefined as
            | { postMessage: (data: string) => void }
            | undefined,
    };
    const ownConsole = { log: () => {} };
    const context = { window, console: ownConsole };
    // The WebView runs this before the page's content loads.
    vm.runInNewContext(script, context);
    return { window, context, received, ownPostMessage, ownConsole };
}

describe("the script injected before a page loads", () => {
    test("a string message from the app's page reaches native unchanged", () => {
        const page = fakePage("file:");
        const message = JSON.stringify({ kind: "request", id: "1", method: "getBookCollection" });
        page.window.postMessage(message);
        expect(page.received).toEqual([wrapped(message)]);
    });

    test("an object message from the app's page reaches native as JSON", () => {
        const page = fakePage("file:");
        const message = { messageType: "backButtonClicked" };
        page.window.postMessage(message);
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
