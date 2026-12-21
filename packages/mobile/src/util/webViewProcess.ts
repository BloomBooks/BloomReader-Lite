import type {
    WebViewRenderProcessGoneEvent,
    WebViewTerminatedEvent,
} from "react-native-webview/lib/WebViewTypes";
import type { MessageSender } from "../api/receiveMessage";

/**
 * The props that make a WebView be replaced when the system ends the process that draws its pages, which Android
 * does to free memory and which happens when a page crashes. A WebView whose process has ended shows a blank screen,
 * and on Android it cannot load a page again, so `replace` should give it a new React key: React then makes a new
 * WebView, which loads its source.
 * @param name Which WebView this is, for the log.
 */
export function replaceWhenProcessEnds(name: MessageSender, replace: () => void) {
    const ended = (how: string) => {
        console.warn(
            `[WebviewHost] The process that draws the ${name} WebView ${how}; making a new WebView.`
        );
        replace();
    };
    return {
        // Android
        onRenderProcessGone: (event: WebViewRenderProcessGoneEvent) =>
            ended(event.nativeEvent.didCrash ? "crashed" : "was ended by the system"),
        // iOS
        onContentProcessDidTerminate: (_event: WebViewTerminatedEvent) => ended("ended"),
    };
}
