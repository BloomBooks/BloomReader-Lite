import type { BloomPlayerMessageTypes } from "@shared/toBackend/bloomPlayerMessages";
import { bridgeAccess, mayHandle } from "../util/bridgeAccess";

/** Where receiveMessage sends a message that may be handled. */
export type MessageReceivers = {
    /** A bridge message (packages/shared/src/bridge), as the string that arrived. */
    bridge: (message: string) => void;
    /** A message of Bloom Player's own, which is not a bridge message. */
    bloomPlayer: (data: unknown) => void;
};

/**
 * Handles a message that a page in the WebView posted, if the page that posted it may send it.
 * Any page in the WebView, Bloom Library's included, can post to the app, so each message is checked against the
 * page that posted it and the token that only the bridge script in the app's own pages holds. A message that fails the check is logged
 * and dropped.
 * @param nativeEvent What react-native-webview's onMessage gives: the message, and the URL of the page that posted it.
 * @param webRootFolder The `file://` URL of the folder that holds the book list and Bloom Player.
 * @param bridgeToken The secret that the app's own pages send with each message (see bridgeToken.ts).
 * @param receivers Bridge messages go to the bridge's server, which checks them against the contract. Other messages
 * are Bloom Player's, which only the app's own pages may send.
 */
export function receiveMessage(
    nativeEvent: { data?: string; url?: string | null } | undefined,
    webRootFolder: string,
    bridgeToken: string,
    receivers: MessageReceivers
): void {
    if (!nativeEvent?.data) {
        // At startup we get a completely spurious
        // message, the source of which I have not been able to track down.
        // However, since it doesn't have any data format we expect, we can easily ignore it.
        return;
    }

    const senderUrl = nativeEvent.url;
    const { message, hasBridgeToken } = unwrap(nativeEvent.data, bridgeToken);
    const access = bridgeAccess(senderUrl, hasBridgeToken, webRootFolder);
    const drop = (messageType: string) =>
        console.warn(
            `[receiveMessage] Dropped a message (${messageType}) from ${String(senderUrl)}, which has ${access} access.`
        );
    if (access === "none") {
        // Not read, because it comes from a page the app knows nothing about.
        drop("not read");
        return;
    }

    let data: unknown;
    try {
        data = JSON.parse(message);
    } catch (e) {
        // A page can post any string, so one that is not JSON is logged and dropped.
        console.log("Unrecognized message: " + message);
        console.warn(e);
        return;
    }

    if (fieldOf(data, "kind") !== undefined) {
        // A bridge message. Its server checks the rest; the method is read here only to check the access.
        const method = fieldOf(data, "method");
        if (!mayHandle(access, method)) {
            drop(String(method));
            return;
        }
        receivers.bridge(message);
        return;
    }

    if (access !== "full") {
        drop(String(fieldOf(data, "messageType")));
        return;
    }
    receivers.bloomPlayer(data);
}

/**
 * Handles a message of Bloom Player's own: backButtonClicked shows the book list, storePageData keeps a value for the
 * open book's page, and every other message is ignored.
 */
export function receiveBloomPlayerMessage(
    data: unknown,
    handlers: BloomPlayerMessageHandlers
): void {
    const messageType = fieldOf(data, "messageType") as BloomPlayerMessageTypes;
    if (messageType === "backButtonClicked") handlers.showBookList();
    else if (messageType === "storePageData") {
        const key = fieldOf(data, "key");
        if (typeof key === "string") handlers.storePageData(key, fieldOf(data, "value"));
    }
}

/** What the app does with the Bloom Player messages that it handles. */
export type BloomPlayerMessageHandlers = {
    showBookList(): void;
    storePageData(key: string, value: unknown): void;
};

/** A field of a message that has not been checked yet, or undefined when it has none. */
function fieldOf(data: unknown, name: string): unknown {
    return typeof data === "object" && data !== null && name in data
        ? (data as Record<string, unknown>)[name]
        : undefined;
}

/**
 * The app's own pages wrap each message as `{ bridgeToken, message }` (see WebviewUtil.BeforeContentLoaded).
 * Returns the message inside such a wrapper, or the whole data when it is not one, and whether the token is the
 * app's. Nothing here logs the data, because the wrapper holds the token.
 */
export function unwrap(
    data: string,
    bridgeToken: string
): { message: string; hasBridgeToken: boolean } {
    let parsed: unknown;
    try {
        parsed = JSON.parse(data);
    } catch {
        return { message: data, hasBridgeToken: false };
    }
    if (
        typeof parsed === "object" &&
        parsed !== null &&
        "bridgeToken" in parsed &&
        "message" in parsed &&
        typeof parsed.message === "string"
    ) {
        return {
            message: parsed.message,
            hasBridgeToken: parsed.bridgeToken === bridgeToken,
        };
    }
    return { message: data, hasBridgeToken: false };
}
