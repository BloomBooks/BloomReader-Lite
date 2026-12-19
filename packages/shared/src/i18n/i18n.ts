// The language in which book titles are shown, and shelf names where no language is given. The UI's own strings are
// react-intl messages in packages/web/src/l10n, which follow the device's language, and the book list names shelves in
// the device's language. Titles stay English until the book list's title rule is built (docs/android-reference/README.md,
// "Book list").
export function currentLang(): string {
    return "en";
}
