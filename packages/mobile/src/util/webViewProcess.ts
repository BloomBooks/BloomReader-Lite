import type {
    WebViewRenderProcessGoneEvent,
    WebViewTerminatedEvent,
} from "react-native-webview/lib/WebViewTypes";
import type { MessageSender } from "../api/receiveMessage";

/**
 * The props that make a WebView be replaced when the system ends the process that draws its pages, which Android
 * does to free memory and which happens when a page crashes. A WebView whose process has ended shows a blank screen,
 * and on Android it cannot load a page again, so `replace` should give it a new React key: React then makes a new
 * WebView, which loads its source. `replace` hears whether the page crashed; iOS does not say, and ends a page's
 * process mostly to free memory, so there it hears false.
 * @param name Which WebView this is, for the log.
 */
export function replaceWhenProcessEnds(name: MessageSender, replace: (crashed: boolean) => void) {
    const ended = (how: string, crashed: boolean) => {
        console.warn(
            `[WebviewHost] The process that draws the ${name} WebView ${how}; making a new WebView.`
        );
        replace(crashed);
    };
    return {
        // Android
        onRenderProcessGone: (event: WebViewRenderProcessGoneEvent) =>
            event.nativeEvent.didCrash ? ended("crashed", true) : ended("was ended by the system", false),
        // iOS
        onContentProcessDidTerminate: (_event: WebViewTerminatedEvent) => ended("ended", false),
    };
}
