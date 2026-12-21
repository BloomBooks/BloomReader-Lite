/**
 * The device's language, which names shelves as the existing Bloom Reader's `Locale.getDefault()` does. It is not the
 * UI language, which is one of the languages that the app ships, so a shelf labelled in German shows its German label
 * on a German device though the UI is in English. Book titles do not use it yet: a book shows the one `title` in its
 * meta.json until the book list's title rule is built (docs/android-reference/README.md, "Book list").
 */
export function currentLang(): string {
    return (typeof navigator !== "undefined" && navigator.language) || "en";
}
