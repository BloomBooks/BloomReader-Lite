/**
 * The app's version and build date, as the existing Bloom Reader shows them in the drawer's header and the About Bloom
 * Reader dialog: "3.4.0, 19 Nov 2026". The date is in the order of Java's "dd MMM yyyy", with the month's short name
 * in the UI language.
 */
export function formatVersionText(
    version: string,
    buildDate: Date,
    locale: string
): string {
    const parts = new Intl.DateTimeFormat(locale, {
        day: "2-digit",
        month: "short",
        year: "numeric",
    }).formatToParts(buildDate);
    const part = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find((p) => p.type === type)?.value ?? "";
    return `${version}, ${part("day")} ${part("month")} ${part("year")}`;
}
