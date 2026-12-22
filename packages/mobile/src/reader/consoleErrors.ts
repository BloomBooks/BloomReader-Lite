import { ANDROID_APP_ORIGIN } from "bloom-reader-shared/bridge/webView";

/** A console error that a frame of the app's WebView logged, as Android's WebView reports it. */
export type ConsoleError = { message: string; line: number; source: string };

/**
 * The address of the scripts with which the book list's page tests whether the WebView can run its modern build.
 * @vitejs/plugin-legacy writes one into index.html, and one, with the file's name first, into the modern build itself.
 * Their error is the test's answer: the page then runs its legacy build.
 */
export const MODERN_BROWSER_TEST = /^data:text\/javascript,.*if\(!import\.meta\.resolve\)/;

/**
 * Handles each console error that a frame of the app's WebView logs (modules/app-origin reports them from every frame),
 * as the existing Bloom Reader's ReaderWebChromeClient does: it writes the error to the error log, and for an error
 * from a script under the book's `activities/` folder, it shows the existing Bloom Reader's message, in English as
 * that is, with the script's address from `activities/` onward. The errors of the app's own pages, the book list and Bloom Player, are left out, because the
 * bridge already brings them to the error log, and so is the error of the page's test for a modern browser.
 */
export function createConsoleErrorReporter(d: {
    log: (line: string) => void;
    showMessage: (text: string) => void;
}): (error: ConsoleError) => void {
    return ({ message, line, source }) => {
        if (originOf(source) === ANDROID_APP_ORIGIN || MODERN_BROWSER_TEST.test(source)) return;
        d.log(`[WEBVIEW] ${message} in line #${line} of ${source}`);
        const activity = source.indexOf("/activities/");
        if (activity >= 0)
            d.showMessage(
                `There might be a problem with an activity on this page or the next: ${message} at line ${line} in ${source.slice(activity + 1)}`
            );
    };
}

function originOf(url: string): string | undefined {
    try {
        return new URL(url).origin;
    } catch {
        return undefined;
    }
}
