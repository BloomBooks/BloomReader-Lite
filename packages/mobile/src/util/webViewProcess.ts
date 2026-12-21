import type {
    WebViewRenderProcessGoneEvent,
    WebViewTerminatedEvent,
} from "react-native-webview/lib/WebViewTypes";

/**
 * The props that make a WebView be replaced when the system ends the process that draws its pages, which Android
 * does to free memory and which happens when a page crashes. A WebView whose process has ended shows a blank screen,
 * and on Android it cannot load a page again, so `replace` should give it a new React key: React then makes a new
 * WebView, which loads its source.
 * @param name Which WebView this is, for the log.
 */
export function replaceWhenProcessEnds(name: string, replace: () => void) {
    return {
        // Android
        onRenderProcessGone: (event: WebViewRenderProcessGoneEvent) => {
            console.warn(
                `[WebviewHost] The process that draws the ${name} WebView ${
                    event.nativeEvent.didCrash ? "crashed" : "was ended by the system"
                }; making a new WebView.`
            );
            replace();
        },
        // iOS
        onContentProcessDidTerminate: (_event: WebViewTerminatedEvent) => {
            console.warn(
                `[WebviewHost] The process that draws the ${name} WebView ended; making a new WebView.`
            );
            replace();
        },
    };
}
