import vm from "node:vm";
import { describe, expect, test, vi } from "vite-plus/test";
import { WebviewUtil } from "./WebviewUtil";

/** A page's window, as far as the injected scripts use it. */
function fakePage(protocol: string) {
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
    vm.runInNewContext(WebviewUtil.BeforeContentLoaded, context);
    return { window, context, received, ownPostMessage, ownConsole };
}

describe("the script injected before a page loads", () => {
    test("a string message from the app's page reaches native unchanged", () => {
        const page = fakePage("file:");
        const message = JSON.stringify({ messageType: "get-book-collection" });
        page.window.postMessage(message);
        expect(page.received).toEqual([message]);
    });

    test("an object message from the app's page reaches native as JSON", () => {
        const page = fakePage("file:");
        const message = { messageType: "go_home" };
        page.window.postMessage(message);
        expect(page.received).toEqual([JSON.stringify(message)]);
    });

    test("a message from Bloom Library reaches native as a message type", () => {
        const page = fakePage("https:");
        page.window.ParentProxy?.postMessage("go_home");
        expect(page.received).toEqual([
            JSON.stringify({ messageType: "go_home" }),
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

describe("frontendCall", () => {
    /** Runs the script in a page with this protocol, and returns what the frontend's method received. */
    function callFrontend(
        protocol: string,
        method: "notify" | "respond",
        argument: unknown
    ) {
        const notify = vi.fn();
        const respond = vi.fn();
        const context = {
            window: {
                location: { protocol },
                bloomReaderLite: { toFrontend: { notify, respond } },
            },
            injected: false,
        };
        vm.runInNewContext(
            WebviewUtil.frontendCall(method, argument),
            context
        );
        return { notify, respond, injected: context.injected };
    }

    // In a script that puts JSON in a string literal by escaping only the quotes, this title closes the string and
    // the call, runs a statement of its own, and comments out the rest.
    const hostileTitle = '");injected=true;//';

    test("a book title with a quote reaches notify whole, and runs nothing", () => {
        const message = JSON.stringify({
            messageType: "book-collection-changed",
            bookCollection: { books: [{ title: hostileTitle }] },
        });
        const result = callFrontend("file:", "notify", message);
        expect(result.injected).toBe(false);
        expect(result.notify).toHaveBeenCalledWith(message);
        expect(JSON.parse(result.notify.mock.calls[0][0])).toEqual(
            JSON.parse(message)
        );
    });

    test("a book title with quotes reaches respond whole, and runs nothing", () => {
        const response = {
            messageType: "get-book-collection-response",
            requestId: "1",
            bookCollection: { books: [{ title: hostileTitle }] },
        };
        const result = callFrontend("file:", "respond", response);
        expect(result.injected).toBe(false);
        expect(result.respond).toHaveBeenCalledWith(response);
    });

    test.each(["https:", "http:", "about:", "data:"])(
        "a page whose protocol is %s gets nothing",
        (protocol) => {
            const result = callFrontend(protocol, "respond", { a: 1 });
            expect(result.respond).not.toHaveBeenCalled();
        }
    );
});
