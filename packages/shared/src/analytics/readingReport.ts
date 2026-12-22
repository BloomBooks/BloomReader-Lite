import type { KeyValueStorage } from "../util/keyValueStorage";
import { serialQueue } from "../util/serialQueue";

/** Where the report that has not been sent yet is kept. React Native's AsyncStorage has this shape. */
export type ReportStorage = KeyValueStorage & { removeItem(key: string): Promise<void> };

/** The storage key of the progress report that waits for its book to close, as the existing Bloom Reader names it. */
export const PENDING_REPORT_KEY = "bloomreader.analytics.pendingProgressReport";

type Report = { event: string; params: Record<string, unknown> };

/**
 * Sends Bloom Player's analytics events as the existing Bloom Reader does. A `sendAnalytics` event goes at once. The
 * `updateBookProgressReport` event ("Pages Read") is kept, each in place of the one before, and sent once, when the
 * book closes, with `readDuration`: the whole seconds that the book has been open while the app was in front, as
 * text, because Bloom Player cannot time it in Android's WebView. The report is also saved, so that one whose book
 * never closed, because the app stopped, is sent when the app next starts. A backend makes one with its own storage
 * and analytics queue.
 */
export function createReadingReport({
    storage,
    track,
    now = Date.now,
}: {
    storage: ReportStorage;
    /** Queues an event. Resolves once the queue has saved it. */
    track: (event: string, properties: Record<string, unknown>) => Promise<void>;
    now?: () => number;
}) {
    let open = false;
    let report: Report | undefined;
    // The reading time before the app last went to the background, and when it last came to the front.
    let readBefore = 0;
    let resumedAt: number | undefined;

    // The report, with the reading time until now.
    const timed = (r: Report): Report => {
        const read = readBefore + (resumedAt === undefined ? 0 : now() - resumedAt);
        r.params.readDuration = String(Math.floor(read / 1000));
        return r;
    };
    // Each write waits for the one before, so that a report that was sent is never saved again after it is cleared.
    const writesInTurn = serialQueue();
    const write = (change: () => Promise<void>) =>
        writesInTurn(change).catch((e) => console.warn("Could not save the reading report.", e));
    const save = (r: Report) => write(() => storage.setItem(PENDING_REPORT_KEY, JSON.stringify(r)));
    // A sent report is forgotten only once the analytics queue has saved it (`queued`), so that the app stopping in
    // between loses no report.
    const forget = (queued: Promise<void> = Promise.resolve()) =>
        write(async () => {
            await queued;
            await storage.removeItem(PENDING_REPORT_KEY);
        });

    return {
        /** A book is about to show in Bloom Player: its reading time starts. */
        bookOpened(): void {
            open = true;
            report = undefined;
            readBefore = 0;
            resumedAt = now();
        },

        /** Bloom Player's `sendAnalytics`: an event to send now. */
        send(event: string, params: Record<string, unknown>): void {
            track(event, params);
        },

        /** Bloom Player's `updateBookProgressReport`: the report to send when the book closes, in place of the last. */
        updateProgress(event: string, params: Record<string, unknown>): void {
            report = { event, params: { ...params } };
            save(timed(report));
        },

        /**
         * The app went to the background or came back. Time in the background is not reading time. While no book is
         * open, it changes nothing.
         */
        appStateChanged(state: string): void {
            if (!open) return;
            if (state === "active") {
                if (resumedAt === undefined) resumedAt = now();
                return;
            }
            if (resumedAt === undefined) return;
            readBefore += now() - resumedAt;
            resumedAt = undefined;
            if (report) save(timed(report));
        },

        /** The book is no longer shown: its progress report, if Bloom Player sent one, goes now. */
        bookClosed(): void {
            if (report) {
                const { event, params } = timed(report);
                forget(track(event, params));
            }
            open = false;
            report = undefined;
            readBefore = 0;
            resumedAt = undefined;
        },

        /** Sends the report that was saved when the app stopped before its book closed. Called as the app starts. */
        async sendPending(): Promise<void> {
            let pending: unknown;
            try {
                const json = await storage.getItem(PENDING_REPORT_KEY);
                if (!json) return;
                pending = JSON.parse(json);
            } catch (e) {
                console.warn("Could not read the reading report that was not sent.", e);
            }
            const r = pending as Partial<Report> | undefined;
            if (r && typeof r.event === "string" && typeof r.params === "object" && r.params !== null) {
                await forget(track(r.event, r.params));
            } else {
                await forget();
            }
        },
    };
}

export type ReadingReport = ReturnType<typeof createReadingReport>;
