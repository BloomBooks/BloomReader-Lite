// The language in which book titles and shelf labels are shown. The UI's own strings are react-intl messages in
// packages/web/src/l10n, which follow the device's language. Titles and labels stay English until the book list's
// title rule and the shelves are built (docs/android-reference/README.md, "Book list").
export function currentLang(): string {
    return "en";
}
