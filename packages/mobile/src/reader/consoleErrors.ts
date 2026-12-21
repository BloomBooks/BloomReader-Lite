import type { BackendEventParams } from "@shared/bridge/contract";
import { ANDROID_APP_ORIGIN } from "@shared/bridge/webView";

/** A console error that a frame of the app's WebView logged, as Android's WebView reports it. */
export type ConsoleError = { message: string; line: number; source: string };

/**
 * Handles each console error that a frame of the app's WebView logs (modules/app-origin reports them from every frame),
 * as the existing Bloom Reader's ReaderWebChromeClient does: it writes the error to the error log, and for an error
 * from a script under the book's `activities/` folder, it has the book list show its "There might be a problem with
 * an activity" message. The errors of the app's own pages, the book list and Bloom Player, are left out, because the
 * bridge already brings them to the error log.
 */
export function createConsoleErrorReporter(d: {
    log: (line: string) => void;
    activityError: (params: BackendEventParams<"activityError">) => void;
}): (error: ConsoleError) => void {
    return ({ message, line, source }) => {
        if (originOf(source) === ANDROID_APP_ORIGIN) return;
        d.log(`[WEBVIEW] ${message} in line #${line} of ${source}`);
        const activity = source.indexOf("/activities/");
        if (activity >= 0) d.activityError({ message, line, source: source.slice(activity + 1) });
    };
}

function originOf(url: string): string | undefined {
    try {
        return new URL(url).origin;
    } catch {
        return undefined;
    }
}
