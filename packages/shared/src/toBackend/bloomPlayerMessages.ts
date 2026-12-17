// Note: Hmm, this file is broader than just BR-Lite and maybe should live elsewhere.
// it could live in its own repository, or maybe better would be to be distributed with BloomPlayer

export type BloomPlayerMessage =
    | SendAnalyticsMessage
    | LogErrorMessage
    | BackButtonClickedMessage;

export type BloomPlayerMessageTypes =
    | "sendAnalytics"
    | "logError"
    | "backButtonClicked";

export type SendAnalyticsMessage = {
    messageType: "sendAnalytics";
    event: "comprehension" | string;
    params: {
        possiblePoints: number;
        actualPoints: number;
        percentRight: number;
    };
};

export type LogErrorMessage = {
    messageType: "logError";
    message: string;
};

export type BackButtonClickedMessage = {
    messageType: "backButtonClicked";
};

// TODO: Add the remaining ones.
