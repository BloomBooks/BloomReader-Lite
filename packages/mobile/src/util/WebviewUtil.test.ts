import vm from "node:vm";
import { expect, test } from "vite-plus/test";
import { WebviewUtil } from "./WebviewUtil";

/** Runs the injected script the way the WebView does, and returns what the page's window.postMessage sends to native. */
function postFromPage(data: unknown): unknown[] {
    const received: unknown[] = [];
    const window = {
        ReactNativeWebView: {
            postMessage: (message: unknown) => {
                if (typeof message !== "string") {
                    throw new TypeError("conversion failure"); // as react-native-webview does
                }
                received.push(message);
            },
        },
        postMessage: (_data: unknown) => {},
    };
    vm.runInNewContext(
        WebviewUtil.JavaScriptInjections.PostMessageWorkaround,
        { window }
    );
    window.postMessage(data);
    return received;
}

test("a string message from the page reaches native unchanged", () => {
    const message = JSON.stringify({ messageType: "get-book-collection" });
    expect(postFromPage(message)).toEqual([message]);
});

test("an object message from the page reaches native as JSON", () => {
    const message = { messageType: "go_home" };
    expect(postFromPage(message)).toEqual([JSON.stringify(message)]);
});

/** Runs the injected script in a page with this protocol, and returns the messages that its ParentProxy sends to native. */
function postThroughParentProxy(protocol: string, message: string) {
    const received: string[] = [];
    const window = {
        location: { protocol },
        ReactNativeWebView: {
            postMessage: (data: string) => received.push(data),
        },
        ParentProxy: undefined as
            | { postMessage: (data: string) => void }
            | undefined,
    };
    vm.runInNewContext(WebviewUtil.JavaScriptInjections.BloomLibraryMessages, {
        window,
    });
    window.ParentProxy?.postMessage(message);
    return received;
}

test("a message from Bloom Library reaches native as a message type", () => {
    expect(postThroughParentProxy("https:", "go_home")).toEqual([
        JSON.stringify({ messageType: "go_home" }),
    ]);
});

test("Bloom Player does not get the object that Bloom Library uses", () => {
    expect(postThroughParentProxy("file:", "go_home")).toEqual([]);
});
