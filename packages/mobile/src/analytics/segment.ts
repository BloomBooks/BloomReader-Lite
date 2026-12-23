import type { QueuedEvent } from "./eventQueue";
import type { AppBuild } from "./events";

/**
 * Where the events go: Bloom Library's proxy for Segment's API, which the existing Bloom Reader also uses. It sends
 * each Segment request to this host in place of api.segment.io, keeping the path.
 */
export const ANALYTICS_URL = "https://analytics.bloomlibrary.org/v1/import";

/**
 * The write keys of the existing Bloom Reader's three Segment sources. The events of this app go to the same sources,
 * and its app id (context.app.namespace) tells them apart from the existing Bloom Reader's.
 */
export const WRITE_KEYS = {
    /** BloomReaderTest */
    test: "FSepBapJtfOi3FfhsEWQjc2Dw0O3ixuY",
    /** BloomReaderBeta */
    beta: "HRltJ1F4vEVgCypIMeRVnjLAMUTAyOAI",
    /** BloomReader */
    release: "EfisyNbRjBYIHyHZ9njJcs5dWF4zabyH",
};

/** The existing Bloom Reader's app id, which this app takes when it replaces that app. */
const EXISTING_BLOOM_READER_ID = "org.sil.bloom.reader";

/**
 * The write key for a build. Until this app has the existing Bloom Reader's id, every build goes to the test source, so
 * that its testers do not count in Bloom Library's statistics. After that, as in the existing Bloom Reader, release and
 * beta builds go to their own sources, and development builds and all others to the test source.
 * @param releaseChannel RELEASE_CHANNEL when the app was built (see app.config.js).
 * @param isDevelopmentBuild Whether the JavaScript is a development bundle (`__DEV__`).
 * @param appId The app's package name.
 */
export function writeKeyFor(releaseChannel: string | undefined, isDevelopmentBuild: boolean, appId: string): string {
    if (isDevelopmentBuild || appId !== EXISTING_BLOOM_READER_ID) return WRITE_KEYS.test;
    if (releaseChannel === "release") return WRITE_KEYS.release;
    if (releaseChannel === "beta") return WRITE_KEYS.beta;
    return WRITE_KEYS.test;
}

/**
 * The body of a request to Segment's batch API: one message for each event, a "track" message for most, and the
 * "identify" and "group" calls of the Stats ID, each with the Stats ID's user when there was one. As Segment's library
 * does for the existing Bloom Reader, every message's context holds the user's traits, the installation's id and the
 * Stats ID's user, and the identify call sends the same traits. Partners' reports read the Stats ID from there
 * (`context_traits_user_id`), not from the message's own `userId`.
 * @param contextFor The context of an event made by the given build of the app.
 */
export function segmentBatch(
    events: QueuedEvent[],
    anonymousId: string,
    contextFor: (build: AppBuild) => Record<string, unknown>,
    sentAt: Date
) {
    return {
        batch: events.map((e) => {
            const user = e.userId ? { userId: e.userId } : {};
            const traits = { anonymousId, ...user };
            return {
                ...(e.type === "identify"
                    ? { type: "identify", traits }
                    : e.type === "group"
                      ? { type: "group", groupId: e.groupId, traits: {} }
                      : { type: "track", event: e.event, properties: e.properties }),
                messageId: e.messageId,
                timestamp: e.timestamp,
                anonymousId,
                ...user,
                context: { ...contextFor(e.build), traits },
                integrations: {},
            };
        }),
        sentAt: sentAt.toISOString(),
    };
}

/** How long a request may take before it counts as failed and its events wait for the next try. */
export const REQUEST_TIMEOUT_MS = 30_000;

/**
 * Posts a batch to the analytics service. It resolves when the service took the batch, and also when it refused it
 * as malformed (a 4xx status other than 408 and 429), because such a batch would be refused every time; it is then logged and
 * dropped. It rejects when the device is offline, the request times out, or the service asks to be tried again later,
 * so that the events wait in the queue.
 */
export async function postBatch(
    fetchFn: typeof fetch,
    writeKey: string,
    body: ReturnType<typeof segmentBatch>
): Promise<void> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
    let response: Response;
    try {
        response = await fetchFn(ANALYTICS_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Basic ${btoa(`${writeKey}:`)}`,
            },
            body: JSON.stringify(body),
            signal: abort.signal,
        });
    } finally {
        clearTimeout(timer);
    }
    if (response.ok) return;
    if (response.status === 408 || response.status === 429 || response.status >= 500) {
        throw new Error(`The analytics service answered ${response.status}.`);
    }
    console.warn(
        `The analytics service refused ${body.batch.length} events (${response.status}); they are dropped.`
    );
}
