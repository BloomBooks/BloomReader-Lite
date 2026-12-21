import { FunctionComponent, PropsWithChildren } from "react";
import { IntlProvider, ReactIntlErrorCode, type IntlConfig } from "react-intl";
import { messagesFor } from "./messages";

const onError: IntlConfig["onError"] = (error) => {
    // The browser may have no number or plural rules for a language such as mam or pbu. The strings still show; only
    // numbers fall back to English formatting.
    if (error.code !== ReactIntlErrorCode.MISSING_DATA) console.error(error);
};

export const LocalizationProvider: FunctionComponent<PropsWithChildren<{ uiLanguage: string }>> = ({
    uiLanguage,
    children,
}) => (
    <IntlProvider locale={uiLanguage} defaultLocale="en" messages={messagesFor(uiLanguage)} onError={onError}>
        {children}
    </IntlProvider>
);
