import { serialQueue } from "bloom-reader-shared/util/serialQueue";
import type { KeyValueStorage } from "bloom-reader-shared/util/keyValueStorage";
import type { AppBuild } from "./events";

/** Where the queue is kept between runs of the app. AsyncStorage has this shape. */
export type QueueStorage = KeyValueStorage;

/** An analytics event that waits to be sent. */
export type QueuedEvent = {
    /** Unique to the event, so that the service can drop a copy that it receives twice. */
    messageId: string;
    event: string;
    properties: Record<string, unknown>;
    /** When the event happened, in ISO 8601. */
    timestamp: string;
    /**
     * The app's version and build when the event happened, so that an event sent after an update still names the
     * build that made it, as Segment's library keeps each queued event's context.
     */
    build: AppBuild;
    /**
     * A Segment "identify" or "group" call, as the existing Bloom Reader makes for its Stats ID, with `userId` or
     * `groupId`; a "track" event when absent, whose `event` and `properties` are used.
     */
    type?: "identify" | "group";
    /** The Stats ID's user when the event happened (see statsId.ts), which Segment's library adds to every call. */
    userId?: string;
    groupId?: string;
};

/**
 * The most events that wait. The existing Bloom Reader's analytics library keeps at most 1000 and drops the oldest
 * when one more arrives; so does this queue.
 */
export const MAX_QUEUED_EVENTS = 1000;
/** The most events sent in one request. */
export const EVENTS_PER_BATCH = 100;

/**
 * Keeps analytics events until they are sent, also across runs of the app, as the existing Bloom Reader's analytics
 * library does while the phone is offline. Events are sent in the order they happened, in batches, and each batch
 * leaves the queue once `send` resolves; the queue is saved when the flush ends. When `send` rejects, the batch and every later event stay for the next
 * `flush`.
 * @param send Sends a batch. It rejects when the batch should be tried again later.
 */
export function createEventQueue({
    storage,
    storageKey,
    send,
    maxEvents = MAX_QUEUED_EVENTS,
    batchSize = EVENTS_PER_BATCH,
}: {
    storage: QueueStorage;
    storageKey: string;
    send: (batch: QueuedEvent[]) => Promise<void>;
    maxEvents?: number;
    batchSize?: number;
}) {
    // The queue, read from storage once. Every change is made to this one array and then saved.
    let events: Promise<QueuedEvent[]> | undefined;
    const queued = () => {
        if (!events) events = read();
        return events;
    };
    const read = async (): Promise<QueuedEvent[]> => {
        try {
            const json = await storage.getItem(storageKey);
            const saved: unknown = json ? JSON.parse(json) : [];
            return Array.isArray(saved) ? saved : [];
        } catch (e) {
            console.warn("Could not read the analytics events that wait to be sent.", e);
            return [];
        }
    };
    // A save writes the whole queue, as it is when the write starts, so one write holds every change made before it.
    // One write runs at a time, and every save asked for before the next write starts shares that write: closing a
    // book adds several events at once, and they go to storage in one write, not one each.
    const writesInTurn = serialQueue();
    let writeToStart: Promise<void> | undefined;
    const save = (list: QueuedEvent[]): Promise<void> =>
        (writeToStart ??= writesInTurn(async () => {
            // From here on, a change needs a write of its own, because this one may not hold it.
            writeToStart = undefined;
            const write = () => storage.setItem(storageKey, JSON.stringify(list));
            // A write that fails is tried once more, because it may be the only write of several events, and no
            // later event may come to cause another.
            await write()
                .catch(write)
                .catch((e) => console.warn("Could not save the analytics events that wait to be sent.", e));
        }));

    // Each flush starts when the one before has ended, so that no event is sent twice.
    const flushesInTurn = serialQueue();
    const sendAll = async (): Promise<boolean> => {
        const list = await queued();
        let sentAny = false;
        let allSent = true;
        while (list.length > 0) {
            const batch = list.slice(0, batchSize);
            try {
                await send(batch);
            } catch (e) {
                console.warn("Could not send analytics events; they wait for the next try.", e);
                allSent = false;
                break;
            }
            // The oldest events may have been dropped while the batch was sent, so each is found by its id.
            const sent = new Set(batch.map((e) => e.messageId));
            for (let i = list.length - 1; i >= 0; i--) {
                if (sent.has(list[i].messageId)) list.splice(i, 1);
            }
            sentAny = true;
        }
        // Saved once, when the flush ends. Should the app stop before then, the batches already sent go again, and
        // the service drops the copies by their messageId.
        if (sentAny) await save(list);
        return allSent;
    };

    return {
        /** Keeps an event, dropping the oldest when the queue is full. */
        async add(event: QueuedEvent): Promise<void> {
            const list = await queued();
            list.push(event);
            if (list.length > maxEvents) list.splice(0, list.length - maxEvents);
            await save(list);
        },

        /** Sends every event that waits. Resolves true when none is left, false when a batch could not be sent. */
        flush(): Promise<boolean> {
            return flushesInTurn(sendAll);
        },

        /** How many events wait. */
        async size(): Promise<number> {
            return (await queued()).length;
        },
    };
}

export type EventQueue = ReturnType<typeof createEventQueue>;
