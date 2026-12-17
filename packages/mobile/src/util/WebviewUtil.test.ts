import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { WebviewUtil } from "./WebviewUtil.ts";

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
    assert.deepEqual(postFromPage(message), [message]);
});

test("an object message from the page reaches native as JSON", () => {
    const message = { messageType: "go_home" };
    assert.deepEqual(postFromPage(message), [JSON.stringify(message)]);
});
