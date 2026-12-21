import type { EventQueue } from "./eventQueue";
import type { AppBuild } from "./events";

/** What the rest of the app asks of analytics. */
export type AnalyticsClient = {
    /** Queues an event, which goes with the next batch. Resolves once the queue has saved the event, or failed to. */
    track(event: string, properties: Record<string, unknown>): Promise<void>;
    /** Queues an event with the device's location added, as the existing Bloom Reader sends some events. */
    trackWithLocation(event: string, properties: Record<string, unknown>): Promise<void>;
    /** Sends every event that waits. Resolves true when none is left. */
    sendAll(): Promise<boolean>;
};

/**
 * As the existing Bloom Reader's analytics library sends them by default: once this many events wait, or this long
 * after an event arrives, whichever comes first. When a send fails, it is tried again after the same time.
 */
export const FLUSH_AT_EVENTS = 20;
export const FLUSH_AFTER_MS = 30_000;

/**
 * The client over a queue of events.
 * @param newId A new unique id for each event.
 * @param build The app's version and build, which each event keeps (see QueuedEvent).
 * @param locationProperties The location properties for an event that goes now (see location.ts).
 */
export function createAnalyticsClient({
    queue,
    newId,
    build,
    now = () => new Date(),
    locationProperties = async () => ({}),
}: {
    queue: EventQueue;
    newId: () => string;
    build: AppBuild;
    now?: () => Date;
    locationProperties?: () => Promise<Record<string, unknown>>;
}): AnalyticsClient {
    const add = (event: string, properties: Record<string, unknown>) =>
        queue.add({ messageId: newId(), event, properties, timestamp: now().toISOString(), build });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
        if (!timer) timer = setTimeout(flush, FLUSH_AFTER_MS);
    };
    const flush = async () => {
        clearTimeout(timer);
        timer = undefined;
        const allSent = await queue.flush();
        if (!allSent) later();
        return allSent;
    };
    const client: AnalyticsClient = {
        track(event, properties) {
            const queued = add(event, properties);
            queued
                .then(async () => {
                    if ((await queue.size()) >= FLUSH_AT_EVENTS) await flush();
                    else later();
                })
                .catch((e) => console.warn(`Could not queue the analytics event ${event}.`, e));
            return queued;
        },
        async trackWithLocation(event, properties) {
            return client.track(event, { ...properties, ...(await locationProperties()) });
        },
        async sendAll() {
            // With nothing waiting, an event is sent anyway, as the existing Bloom Reader sends one for its
            // "Attempting to send reading stats..." line, so that success means the service was reached just now.
            if ((await queue.size()) === 0) await add("Check For Sending Events", {});
            return flush();
        },
    };
    return client;
}

let client: AnalyticsClient | undefined;

/** Makes the client the one that `track` uses. The app does this once, as it starts (see appAnalytics.ts). */
export function setAnalyticsClient(c: AnalyticsClient | undefined): void {
    client = c;
}

/**
 * Sends an analytics event, with the existing Bloom Reader's name and properties. Before analytics has started, and
 * in tests, it does nothing. Resolves once the queue has saved the event, or failed to.
 */
export function track(event: string, properties: Record<string, unknown> = {}): Promise<void> {
    return client ? client.track(event, properties) : Promise.resolve();
}

/**
 * Sends an analytics event with the location properties that the existing Bloom Reader adds to "Install Attributed",
 * "Download Book" and Bloom Player's events (see location.ts). Before analytics has started, and in tests, it does
 * nothing.
 */
export function trackWithLocation(event: string, properties: Record<string, unknown> = {}): Promise<void> {
    return client ? client.trackWithLocation(event, properties) : Promise.resolve();
}

/**
 * Sends every event that waits, for the drawer's "reading stats" line. Resolves true when none is left. Where
 * analytics has not started (iOS), no event ever waits, so it resolves true and the drawer does not keep trying.
 */
export function sendAllEvents(): Promise<boolean> {
    return client ? client.sendAll() : Promise.resolve(true);
}
