/** What the app's one WebView is showing. */
export type Screen = "book-list" | "book" | "library";

export function screenAt(url: string): Screen {
    const { protocol, pathname } = new URL(url);
    if (protocol === "http:" || protocol === "https:") return "library";
    return pathname.endsWith("/bloomplayer.htm") ? "book" : "book-list";
}
