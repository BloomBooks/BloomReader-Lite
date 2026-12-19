import type { EventQueue } from "./eventQueue";

/** What the rest of the app asks of analytics. */
export type AnalyticsClient = {
    /** Queues an event, which goes with the next batch. */
    track(event: string, properties: Record<string, unknown>): void;
    /** Sends every event that waits. Resolves true when none is left. */
    sendAll(): Promise<boolean>;
};

/**
 * As the existing Bloom Reader's analytics library sends them by default: once this many events wait, or this long
 * after an event arrives, whichever comes first.
 */
export const FLUSH_AT_EVENTS = 20;
export const FLUSH_AFTER_MS = 30_000;

/**
 * The client over a queue of events.
 * @param newId A new unique id for each event.
 */
export function createAnalyticsClient({
    queue,
    newId,
    now = () => new Date(),
}: {
    queue: EventQueue;
    newId: () => string;
    now?: () => Date;
}): AnalyticsClient {
    const add = (event: string, properties: Record<string, unknown>) =>
        queue.add({ messageId: newId(), event, properties, timestamp: now().toISOString() });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
        clearTimeout(timer);
        timer = undefined;
        return queue.flush();
    };
    return {
        track(event, properties) {
            add(event, properties)
                .then(async () => {
                    if ((await queue.size()) >= FLUSH_AT_EVENTS) await flush();
                    else if (!timer) timer = setTimeout(flush, FLUSH_AFTER_MS);
                })
                .catch((e) => console.warn(`Could not queue the analytics event ${event}.`, e));
        },
        async sendAll() {
            // With nothing waiting, an event is sent anyway, as the existing Bloom Reader sends one for its
            // "Attempting to send reading stats..." line, so that success means the service was reached just now.
            if ((await queue.size()) === 0) await add("Check For Sending Events", {});
            return flush();
        },
    };
}

let client: AnalyticsClient | undefined;

/** Makes the client the one that `track` uses. The app does this once, as it starts (see appAnalytics.ts). */
export function setAnalyticsClient(c: AnalyticsClient | undefined): void {
    client = c;
}

/**
 * Sends an analytics event, with the existing Bloom Reader's name and properties. Before analytics has started, and
 * in tests, it does nothing.
 */
export function track(event: string, properties: Record<string, unknown> = {}): void {
    client?.track(event, properties);
}

/** Sends every event that waits, for the drawer's "reading stats" line. False when analytics has not started. */
export function sendAllEvents(): Promise<boolean> {
    return client ? client.sendAll() : Promise.resolve(false);
}
