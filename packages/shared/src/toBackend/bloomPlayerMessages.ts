// Note: Hmm, this file is broader than just this app and maybe should live elsewhere.
// it could live in its own repository, or maybe better would be to be distributed with BloomPlayer

import { SCRIPT_LAST_LINE, scriptStringLiteral } from "../bridge/webView";

export type BloomPlayerMessage =
    | SendAnalyticsMessage
    | UpdateBookProgressReportMessage
    | LogErrorMessage
    | BackButtonClickedMessage
    | StorePageDataMessage;

export type BloomPlayerMessageTypes = BloomPlayerMessage["messageType"];

/**
 * An analytics event to send now, such as "BookOrShelf opened" or a quiz's result. `params` are the event's
 * properties: the book's own (title, bookInstanceId, contentLang and the like) and the event's.
 */
export type SendAnalyticsMessage = {
    messageType: "sendAnalytics";
    event: string;
    params: Record<string, unknown>;
};

/**
 * The reading progress of the open book so far, as an analytics event ("Pages Read") that the app sends once, when
 * the book closes. Each message takes the place of the one before.
 */
export type UpdateBookProgressReportMessage = {
    messageType: "updateBookProgressReport";
    event: string;
    params: Record<string, unknown>;
};

export type LogErrorMessage = {
    messageType: "logError";
    message: string;
};

export type BackButtonClickedMessage = {
    messageType: "backButtonClicked";
};

/**
 * A value that an activity in the book, such as a quiz, keeps for its page. `key` names the page and the value, as
 * `p<page index>.<name>`. Bloom Player gets every value back in `restorePageData` when the book opens again.
 */
export type StorePageDataMessage = {
    messageType: "storePageData";
    key: string;
    value: unknown;
};

// TODO: Add the remaining ones.

/** The file name of Bloom Player's page. */
export const BLOOM_PLAYER_PAGE = "bloomplayer.htm";

/** A message from the app to Bloom Player. */
export type ToBloomPlayerMessage =
    | { messageType: "control"; pause: true }
    | { messageType: "control"; resume: true }
    | { messageType: "restorePageData"; pageData: Record<string, unknown> };

/**
 * The script with which the app sends Bloom Player a message: a "message" event on the page's window, which is where
 * Bloom Player listens. (react-native-webview's own postMessage on Android sends the event to the document, which
 * Bloom Player does not hear.) It does nothing unless the page is Bloom Player's, because the WebView may have moved
 * on to the book list by the time the message goes.
 */
export function bloomPlayerDeliveryScript(message: ToBloomPlayerMessage): string {
    return `if (window.location.pathname.endsWith("/${BLOOM_PLAYER_PAGE}")) { window.dispatchEvent(new MessageEvent("message", { data: ${scriptStringLiteral(JSON.stringify(message))} })); }
${SCRIPT_LAST_LINE}`;
}
