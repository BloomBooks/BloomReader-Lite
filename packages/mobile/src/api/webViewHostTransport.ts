import { Listeners, Transport } from "bloom-reader-shared/bridge/transport";
import { webViewDeliveryScript } from "bloom-reader-shared/bridge/webView";

type ScriptRunner = { injectJavaScript(script: string): void };

/**
 * The native host's half of the transport to the frontend in the WebView (the page's half is in
 * packages/shared/src/bridge/webView.ts). A message goes to the page as one injected call. A message from the page
 * arrives through `deliver`, which receiveMessage calls once the message has passed the bridge's access check.
 * `setWebView` gives it the WebView to send through, or null when there is none.
 */
export function createWebViewHostTransport(): Transport & {
    deliver(message: string): void;
    setWebView(webView: ScriptRunner | null): void;
} {
    const listeners = new Listeners();
    let webView: ScriptRunner | null = null;
    return {
        setWebView: (current) => {
            webView = current;
        },
        send(message) {
            if (!webView) {
                console.warn(
                    "[bridge] Could not send a message to the WebView, which is not ready."
                );
                return;
            }
            webView.injectJavaScript(webViewDeliveryScript(message));
        },
        onMessage: (callback) => listeners.add(callback),
        deliver: (message) => listeners.deliver(message),
    };
}
