import { MessageToFrontend } from "@shared/toFrontend/messages";
import { ResponseToFrontend } from "@shared/toFrontend/responses";
import { useCallback, useContext } from "react";
import WebView from "react-native-webview";
import { BloomContext } from "../BloomContext";
import { WebviewUtil } from "../util/WebviewUtil";

export function useNotifyFrontend() {
    const { activeWebviewRef } = useContext(BloomContext);

    const handler = useCallback((message: MessageToFrontend) => {
        console.log("Backend -> FrontEnd:", message.messageType);

        const messageStr = JSON.stringify(message).replaceAll('"', '\\"');
        const action = `
    window.bloomReaderLite?.toFrontend?.notify("${messageStr}");
            `;

        doActionOnFrontend(action, activeWebviewRef?.current);
    }, [activeWebviewRef]);

    return handler;
}

export function useRespondToFrontend() {
    const { activeWebviewRef } = useContext(BloomContext);

    const handler = useCallback((message: ResponseToFrontend) => {
        console.log("Backend -> FrontEnd:", message.messageType);

        const action = `
window.bloomReaderLite?.toFrontend?.respond(${JSON.stringify(message)})
`;

        doActionOnFrontend(action, activeWebviewRef?.current);
    }, [activeWebviewRef]);

    return handler;
}

/**
 * Helper function to help send a message to the frontend
 * @param jsCode The Javascript code to inject which performs the action
 * @param webview The webview which contains the frontend.
 */
function doActionOnFrontend(
    jsCode: string,
    webview: WebView<object> | undefined | null
) {
    if (!webview) {
        console.warn(
            "An attempt was made to send a message to the webview before it was ready."
        );
        return;
    }

    webview.injectJavaScript(
        jsCode + WebviewUtil.JavaScriptInjections.LastLineWorkaround
    );
}
