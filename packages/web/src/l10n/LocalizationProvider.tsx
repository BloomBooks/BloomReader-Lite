import { FunctionComponent, PropsWithChildren } from "react";
import { IntlProvider, ReactIntlErrorCode } from "react-intl";
import { chooseUiLanguage, isRightToLeft, messagesFor } from "./messages";

// The device's languages do not change while the page is open, and bloom-player and Bloom Library read the same list.
const uiLanguage = chooseUiLanguage(navigator.languages?.length ? navigator.languages : [navigator.language]);
document.documentElement.lang = uiLanguage;
document.documentElement.dir = isRightToLeft(uiLanguage) ? "rtl" : "ltr";

export const LocalizationProvider: FunctionComponent<PropsWithChildren> = ({ children }) => (
    <IntlProvider
        locale={uiLanguage}
        defaultLocale="en"
        messages={messagesFor(uiLanguage)}
        onError={(error) => {
            // The browser may have no number or plural rules for a language such as mam or pbu. The strings still
            // show; only numbers fall back to English formatting.
            if (error.code !== ReactIntlErrorCode.MISSING_DATA) console.error(error);
        }}
    >
        {children}
    </IntlProvider>
);
