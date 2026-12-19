/**
 * The device's language, which names shelves as the existing Bloom Reader's `Locale.getDefault()` does. It is not the
 * UI language, which is one of the languages that the app ships, so a shelf labelled in German shows its German label
 * on a German device though the UI is in English.
 */
export function deviceLanguage(): string {
    return navigator.language || "en";
}
