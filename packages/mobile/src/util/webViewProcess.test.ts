import { afterEach, expect, test, vi } from "vite-plus/test";
import type {
    WebViewRenderProcessGoneEvent,
    WebViewTerminatedEvent,
} from "react-native-webview/lib/WebViewTypes";

const { writeToErrorLog } = vi.hoisted(() => ({ writeToErrorLog: vi.fn((_message: string) => {}) }));
vi.mock("./ErrorLog", () => ({
    logError: (message: string) => {
        console.warn(message);
        writeToErrorLog(message);
    },
}));

import { replaceWhenProcessEnds } from "./webViewProcess";

afterEach(() => {
    vi.restoreAllMocks();
    writeToErrorLog.mockClear();
});

test.each([true, false])(
    "on Android, a WebView whose process ended (crashed: %s) is replaced once, says whether it crashed, and the end is logged",
    (didCrash) => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const replace = vi.fn();
        replaceWhenProcessEnds("library", replace).onRenderProcessGone({
            nativeEvent: { didCrash },
        } as WebViewRenderProcessGoneEvent);
        expect(replace).toHaveBeenCalledExactlyOnceWith(didCrash);
        expect(warn.mock.calls.flat().join()).toContain(
            didCrash ? "crashed" : "ended by the system"
        );
        // Only a crash goes to the error log.
        expect(writeToErrorLog).toHaveBeenCalledTimes(didCrash ? 1 : 0);
    }
);

test("on iOS, a WebView whose process ended is replaced once, as not crashed", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const replace = vi.fn();
    replaceWhenProcessEnds("app", replace).onContentProcessDidTerminate(
        {} as WebViewTerminatedEvent
    );
    expect(replace).toHaveBeenCalledExactlyOnceWith(false);
});
