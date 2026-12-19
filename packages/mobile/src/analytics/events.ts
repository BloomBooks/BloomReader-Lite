import type { BookMeta } from "@shared/books/bookMeta";

/** An analytics event's name and properties. */
export type AnalyticsEvent = [event: string, properties: Record<string, unknown>];

/** The app's version (such as "0.1.0") and build number (such as "1"), as the analytics library reports them. */
export type AppBuild = { version: string; build: string };

/**
 * The lifecycle event of a start of the app, as Segment's library sends it for the existing Bloom Reader
 * (`trackApplicationLifecycleEvents`): "Application Installed" on the first start, "Application Updated" on the
 * first start of another version or build, and none otherwise.
 * @param previous The version and build of the last start, or null when the app has not started before.
 */
export function lifecycleEvents(previous: AppBuild | null, current: AppBuild): AnalyticsEvent[] {
    if (!previous) {
        return [["Application Installed", { version: current.version, build: current.build }]];
    }
    if (previous.version === current.version && previous.build === current.build) return [];
    return [
        [
            "Application Updated",
            {
                previous_version: previous.version,
                previous_build: previous.build,
                version: current.version,
                build: current.build,
            },
        ],
    ];
}

/**
 * "Application Opened", as Segment's library sends it: when the app starts, with its version and build, and each
 * time it comes back from the background.
 */
export function applicationOpened(fromBackground: boolean, current: AppBuild): AnalyticsEvent {
    return [
        "Application Opened",
        fromBackground
            ? { from_background: true }
            : { from_background: false, version: current.version, build: current.build },
    ];
}

/**
 * The lifecycle event when the app's state changes (React Native's AppState): "Application Backgrounded" when it
 * goes to the background, "Application Opened" when it comes back. Android has no "inactive" state.
 */
export function appStateEvent(
    previous: string,
    next: string,
    current: AppBuild
): AnalyticsEvent | undefined {
    if (next === "background" && previous !== "background") return ["Application Backgrounded", {}];
    if (next === "active" && previous === "background") return applicationOpened(true, current);
    return undefined;
}

/**
 * "Install Attributed", which the existing Bloom Reader sends on its first start, naming the app that installed it.
 * @param installer The installer's package name, such as "com.android.vending", or null when Android knows none.
 */
export function installAttributed(installer: string | null | undefined): AnalyticsEvent {
    return [
        "Install Attributed",
        { provider: "getInstallerPackageName", installer: installer || "unknown" },
    ];
}

/**
 * "Download Book", when a book downloaded from Bloom Library is in the collection, with the existing Bloom Reader's
 * properties.
 * @param sourceUrl The Bloom Library page that asked for the download, such as
 * `https://alpha.bloomlibrary.org/app-hosted-v1/language:af/book/FONq0aa85h?lang=af`, which names the book's database
 * id (`bookDbId`) and the language (`lang`). Empty when it is not known.
 */
export function downloadBook(meta: BookMeta, sourceUrl: string): AnalyticsEvent {
    // As the existing Bloom Reader reads them: the id runs from the last "/" to the last "?", or to the end, and the
    // language is everything after the last "lang=".
    let bookDbId = "";
    const lastSlash = sourceUrl.lastIndexOf("/");
    let queryIndex = sourceUrl.lastIndexOf("?");
    if (queryIndex < 0) queryIndex = sourceUrl.length;
    if (lastSlash >= 0 && queryIndex > lastSlash) bookDbId = sourceUrl.substring(lastSlash + 1, queryIndex);
    const lastLang = sourceUrl.lastIndexOf("lang=");
    const lang = lastLang > 0 ? sourceUrl.substring(lastLang + 5) : "";

    return [
        "Download Book",
        {
            bookInstanceId: meta.bookInstanceId ?? "",
            title: meta.title ?? "",
            originalTitle: meta.originalTitle ?? "",
            brandingProjectName: meta.brandingProjectName ?? "",
            publisher: meta.publisher ?? "",
            originalPublisher: meta.originalPublisher ?? "",
            bookDbId,
            lang,
            downloadSourceUrl: sourceUrl,
        },
    ];
}

/**
 * A Bloom Player message that carries an analytics event: `sendAnalytics`, to send now, or
 * `updateBookProgressReport`, the reading progress to send when the book closes. Undefined for any other message. As
 * in the existing Bloom Reader, one without a text `event` or an object `params` is logged and dropped.
 */
export function bloomPlayerAnalytics(
    data: unknown
): { kind: "send" | "progress"; event: string; params: Record<string, unknown> } | undefined {
    if (typeof data !== "object" || data === null) return undefined;
    const { messageType, event, params } = data as Record<string, unknown>;
    let kind: "send" | "progress";
    if (messageType === "sendAnalytics") kind = "send";
    else if (messageType === "updateBookProgressReport") kind = "progress";
    else return undefined;
    if (typeof event !== "string" || typeof params !== "object" || params === null || Array.isArray(params)) {
        console.warn(`[analytics] Bloom Player's ${messageType} has no event or params, so it is dropped.`);
        return undefined;
    }
    return { kind, event, params: { ...(params as Record<string, unknown>) } };
}
