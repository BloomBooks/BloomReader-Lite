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

        // notify takes the message as a string of JSON.
        doActionOnFrontend(
            WebviewUtil.frontendCall("notify", JSON.stringify(message)),
            activeWebviewRef?.current
        );
    }, [activeWebviewRef]);

    return handler;
}

export function useRespondToFrontend() {
    const { activeWebviewRef } = useContext(BloomContext);

    const handler = useCallback((message: ResponseToFrontend) => {
        console.log("Backend -> FrontEnd:", message.messageType);

        doActionOnFrontend(
            WebviewUtil.frontendCall("respond", message),
            activeWebviewRef?.current
        );
    }, [activeWebviewRef]);

    return handler;
}

/**
 * Helper function to help send a message to the frontend
 * @param jsCode The Javascript code to inject which performs the action, from WebviewUtil.frontendCall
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

    webview.injectJavaScript(jsCode);
}
