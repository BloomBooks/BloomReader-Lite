import { expect, test, vi } from "vite-plus/test";

vi.mock("expo-file-system", () => ({ File: class {}, Paths: { document: { uri: "file:///documents" } } }));

import { recordUncaughtErrors } from "./uncaughtErrors";

/** React Native's ErrorUtils, with a fake of the handler that reports a crash. */
function fakeErrorUtils() {
    const report = vi.fn((_error: unknown, _isFatal?: boolean) => {});
    let handler = report;
    return {
        report,
        errorUtils: {
            getGlobalHandler: () => handler,
            setGlobalHandler: (h: typeof handler) => (handler = h),
        },
        throwUncaught: (error: unknown, isFatal: boolean) => handler(error, isFatal),
    };
}

test("a fatal error is written to the log, then reported as React Native reports it", () => {
    const { report, errorUtils, throwUncaught } = fakeErrorUtils();
    const order: string[] = [];
    const log = vi.fn((_message: string) => order.push("log"));
    report.mockImplementation(() => order.push("report"));
    recordUncaughtErrors(errorUtils, log);

    const error = new TypeError("x is undefined");
    error.stack = "TypeError: x is undefined\n    at read (book.js:1)";
    throwUncaught(error, true);

    expect(log.mock.calls).toEqual([["Uncaught fatal error: TypeError: x is undefined\n    at read (book.js:1)"]]);
    expect(report.mock.calls).toEqual([[error, true]]);
    // Written first, because reporting a fatal error ends the app.
    expect(order).toEqual(["log", "report"]);
});

test("an error that is not fatal is written and reported as not fatal", () => {
    const { report, errorUtils, throwUncaught } = fakeErrorUtils();
    const log = vi.fn();
    recordUncaughtErrors(errorUtils, log);
    throwUncaught("gone", false);
    expect(log.mock.calls).toEqual([["Uncaught error: gone"]]);
    expect(report.mock.calls).toEqual([["gone", false]]);
});

test("an error that cannot be written as text is still reported", () => {
    const { report, errorUtils, throwUncaught } = fakeErrorUtils();
    recordUncaughtErrors(errorUtils, vi.fn());
    const unprintable = { toString: null };
    expect(() => throwUncaught(unprintable, true)).toThrow();
    expect(report.mock.calls).toEqual([[unprintable, true]]);
});

test("installing twice, as Fast Refresh does, writes each error once", () => {
    const { report, errorUtils, throwUncaught } = fakeErrorUtils();
    const log = vi.fn();
    recordUncaughtErrors(errorUtils, log);
    recordUncaughtErrors(errorUtils, log);
    throwUncaught("gone", false);
    expect(log).toHaveBeenCalledOnce();
    expect(report).toHaveBeenCalledOnce();
});
