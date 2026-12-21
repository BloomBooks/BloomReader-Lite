// Note: Hmm, this file is broader than just this app and maybe should live elsewhere.
// it could live in its own repository, or maybe better would be to be distributed with BloomPlayer

/** The messages of Bloom Player's that the app handles. Bloom Player posts each to its parent window as JSON. */
export type BloomPlayerMessage =
    | SendAnalyticsMessage
    | UpdateBookProgressReportMessage
    | LogErrorMessage
    | BackButtonClickedMessage
    | StorePageDataMessage;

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

/** Bloom Player's page, in the folder that holds the book list. */
export const BLOOM_PLAYER_PAGE = "bloom-player/bloomplayer.htm";

/** A message from the app to Bloom Player, which the app posts to Bloom Player's window as JSON. */
export type ToBloomPlayerMessage =
    | { messageType: "control"; pause: true }
    | { messageType: "control"; resume: true }
    | { messageType: "restorePageData"; pageData: Record<string, unknown> };

/**
 * Reads what Bloom Player posted: its JSON text, or an object. Gives undefined for a message that the app does not
 * handle (such as `hideNavBar`) and for anything that is not a message. As in the existing Bloom Reader, an analytics
 * message without a text `event` or an object `params` is logged and dropped. The params are a copy, which the app may
 * change.
 */
export function readBloomPlayerMessage(posted: unknown): BloomPlayerMessage | undefined {
    let data = posted;
    if (typeof posted === "string") {
        try {
            data = JSON.parse(posted);
        } catch {
            return undefined;
        }
    }
    if (typeof data !== "object" || data === null) return undefined;
    const fields = data as Record<string, unknown>;
    const { messageType } = fields;
    switch (messageType) {
        case "backButtonClicked":
            return { messageType };
        case "logError":
            return { messageType, message: String(fields.message) };
        case "storePageData":
            return typeof fields.key === "string"
                ? { messageType, key: fields.key, value: fields.value }
                : undefined;
        case "sendAnalytics":
        case "updateBookProgressReport": {
            const { event, params } = fields;
            if (typeof event !== "string" || typeof params !== "object" || params === null || Array.isArray(params)) {
                console.warn(`[analytics] Bloom Player's ${messageType} has no event or params, so it is dropped.`);
                return undefined;
            }
            return { messageType, event, params: { ...(params as Record<string, unknown>) } };
        }
        default:
            return undefined;
    }
}
