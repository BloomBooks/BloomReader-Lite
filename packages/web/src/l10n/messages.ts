import languages from "./languages.json";
import newStrings from "./strings.en.json";
import { matchLocale } from "bloom-reader-shared/i18n/matchLocale";

// Every language is bundled into the app, because the app has to work offline. vite.config.ts converts each
// strings.xml into react-intl messages at build time.
const existingStrings = import.meta.glob<Record<string, string>>("./existing-bloom-reader/*.xml", {
    eager: true,
    query: "?icu",
    import: "default",
});

/** The messages that the existing Bloom Reader's strings.xml for this language holds, converted. */
export function existingMessages(tag: string): Record<string, string> {
    return existingStrings[`./existing-bloom-reader/${tag}.xml`] ?? {};
}

export const englishMessages: Record<string, string> = {
    ...existingMessages("en"),
    ...Object.fromEntries(Object.entries(newStrings).map(([id, { message }]) => [id, message])),
};

/** "en" and every language that ships. */
export const uiLanguages: readonly string[] = ["en", ...languages.languages.map(({ tag }) => tag)];

/** The language's messages, with English for any string it lacks. */
export function messagesFor(tag: string): Record<string, string> {
    return tag === "en" ? englishMessages : { ...englishMessages, ...existingMessages(tag) };
}

export function chooseUiLanguage(requested: readonly string[]): string {
    return matchLocale(requested, uiLanguages, languages.aliases);
}

/** Chooses the UI language from the device's languages and sets the page's lang and dir from it. */
export function setUpUiLanguage(): string {
    const uiLanguage = chooseUiLanguage(navigator.languages?.length ? navigator.languages : [navigator.language]);
    document.documentElement.lang = uiLanguage;
    document.documentElement.dir = languages.rightToLeft.includes(uiLanguage) ? "rtl" : "ltr";
    return uiLanguage;
}
