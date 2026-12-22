import type {
    WebViewRenderProcessGoneEvent,
    WebViewTerminatedEvent,
} from "react-native-webview/lib/WebViewTypes";
import type { MessageSender } from "../api/receiveMessage";
import { logError } from "./ErrorLog";

/**
 * The props that make a WebView be replaced when the system ends the process that draws its pages, which Android
 * does to free memory and which happens when a page crashes. A WebView whose process has ended shows a blank screen,
 * and on Android it cannot load a page again, so `replace` should give it a new React key: React then makes a new
 * WebView, which loads its source. `replace` hears whether the page crashed; iOS does not say, and ends a page's
 * process mostly to free memory, so there it hears false.
 * A crash goes to the error log too.
 * @param name Which WebView this is, for the log.
 */
export function replaceWhenProcessEnds(name: MessageSender, replace: (crashed: boolean) => void) {
    const ended = (how: string, crashed: boolean) => {
        const message = `[WebviewHost] The process that draws the ${name} WebView ${how}; making a new WebView.`;
        if (crashed) logError(message);
        else console.warn(message);
        replace(crashed);
    };
    return {
        // Android
        onRenderProcessGone: ({ nativeEvent: { didCrash } }: WebViewRenderProcessGoneEvent) =>
            ended(didCrash ? "crashed" : "was ended by the system", didCrash),
        // iOS
        onContentProcessDidTerminate: (_event: WebViewTerminatedEvent) => ended("ended", false),
    };
}
