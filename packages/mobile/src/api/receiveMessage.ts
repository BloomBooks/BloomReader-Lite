import { IBloomReaderLiteApi } from "@shared/api";
import { handleMessageReceived } from "@shared/handleMessageReceived";
import { MessageToBackend } from "@shared/toBackend/messages";
import { bridgeAccess, mayHandle } from "../util/bridgeAccess";

/**
 * Handles a message that a page in the WebView posted, if the page that posted it may send it.
 * Any page in the WebView, Bloom Library's included, can post to the app, so each message is checked against the
 * page that posted it, and a message that fails the check is logged and dropped.
 * @param nativeEvent What react-native-webview's onMessage gives: the message, and the URL of the page that posted it.
 * @param webRootFolder The `file://` URL of the folder that holds the book list and Bloom Player.
 */
export function receiveMessage(
    nativeEvent: { data?: string; url?: string | null } | undefined,
    platform: string,
    webRootFolder: string,
    api: IBloomReaderLiteApi
): void {
    if (!nativeEvent?.data) {
        // At startup we get a completely spurious
        // message, the source of which I have not been able to track down.
        // However, since it doesn't have any data format we expect, we can easily ignore it.
        return;
    }

    const senderUrl = nativeEvent.url;
    const access = bridgeAccess(senderUrl, platform, webRootFolder);
    const drop = (messageType: string) =>
        console.warn(
            `[receiveMessage] Dropped a message (${messageType}) from ${String(senderUrl)}, which has ${access} access.`
        );
    if (access === "none") {
        // Not read, because it comes from a page the app knows nothing about.
        drop("not read");
        return;
    }

    // TODO: Should theoretically do real runtime validation of the events,
    // not just "as ..."
    let data: MessageToBackend;
    try {
        data = JSON.parse(nativeEvent.data) as MessageToBackend;
    } catch (e) {
        console.log("Unrecognized message: " + nativeEvent.data);
        console.warn(e);

        // data is an arbitrary string. There's no guarantee that the producer of the message
        // needs to produce a JSON-parseable string.
        //
        //  Anyway, so if there's an error, we'll just swallow and ignore this unrecognized message.
        return;
    }

    if (!mayHandle(access, data?.messageType)) {
        drop(String(data?.messageType));
        return;
    }

    handleMessageReceived(data, api);
}
