import { expect, test, vi } from "vite-plus/test";
import { createConsoleErrorReporter } from "./consoleErrors";

function reporter() {
    const d = { log: vi.fn((_line: string) => {}), showMessage: vi.fn((_text: string) => {}) };
    return { d, report: createConsoleErrorReporter(d) };
}

test("an activity's error is logged, and shows the existing Bloom Reader's message, with its script from activities/ onward", () => {
    const { d, report } = reporter();
    const source = "https://book.appassets.androidplatform.net/activities/Unit%201/js/main.js";
    report({ message: "ReferenceError: cp is not defined", line: 12, source });
    expect(d.log).toHaveBeenCalledWith(`[WEBVIEW] ReferenceError: cp is not defined in line #12 of ${source}`);
    expect(d.showMessage).toHaveBeenCalledWith(
        "There might be a problem with an activity on this page or the next: ReferenceError: cp is not defined at line 12 in activities/Unit%201/js/main.js"
    );
});

test("another error of the book is logged, without a message", () => {
    const { d, report } = reporter();
    report({ message: "x", line: 1, source: "https://book.appassets.androidplatform.net/widget/activities.js" });
    report({ message: "y", line: 2, source: "" });
    expect(d.log).toHaveBeenCalledTimes(2);
    expect(d.showMessage).not.toHaveBeenCalled();
});

test("the errors of the book list and Bloom Player are left to the bridge, which logs them already", () => {
    const { d, report } = reporter();
    report({ message: "x", line: 1, source: "https://appassets.androidplatform.net/www/assets/index.js" });
    report({ message: "x", line: 1, source: "https://appassets.androidplatform.net/www/bloom-player/activities/a.js" });
    expect(d.log).not.toHaveBeenCalled();
    expect(d.showMessage).not.toHaveBeenCalled();
});

test.each([
    ["the page", ""],
    ["the modern build", '"index-Q66j7-3P.js";'],
])("the error of the test for a modern browser in %s, which an old WebView fails, is not logged", (_where, name) => {
    const { d, report } = reporter();
    report({
        message: "Uncaught Error: import.meta.resolve not supported",
        line: 1,
        source: `data:text/javascript,${name}if(!import.meta.resolve)throw Error("import.meta.resolve not supported")`,
    });
    expect(d.log).not.toHaveBeenCalled();
    expect(d.showMessage).not.toHaveBeenCalled();
});
