/**
 * The app's version and build date, as the existing Bloom Reader shows them in the drawer's header and the About Bloom
 * Reader dialog: "3.4.0, 19 Nov 2026". The date is in the order of Java's "dd MMM yyyy", with the month's short name
 * in the UI language. The oldest WebViews that the app supports, Chrome 54 to 56, have no formatToParts, so there each
 * part is formatted alone.
 */
export function formatVersionText(
    version: string,
    buildDate: Date,
    locale: string
): string {
    const options = { day: "2-digit", month: "short", year: "numeric" } as const;
    const format = new Intl.DateTimeFormat(locale, options);
    const parts = typeof format.formatToParts === "function" ? format.formatToParts(buildDate) : undefined;
    const part = (type: keyof typeof options) =>
        parts
            ? (parts.find((p) => p.type === type)?.value ?? "")
            : new Intl.DateTimeFormat(locale, { [type]: options[type] }).format(buildDate);
    return `${version}, ${part("day")} ${part("month")} ${part("year")}`;
}
