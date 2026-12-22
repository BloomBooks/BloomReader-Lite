import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import type { QueuedEvent } from "./eventQueue";
import { postBatch, segmentBatch, WRITE_KEYS, writeKeyFor } from "./segment";

test.each([
    ["release", false, WRITE_KEYS.release],
    ["beta", false, WRITE_KEYS.beta],
    ["alpha", false, WRITE_KEYS.test],
    ["developer", false, WRITE_KEYS.test],
    ["release-internal", false, WRITE_KEYS.test],
    [undefined, false, WRITE_KEYS.test],
    ["release", true, WRITE_KEYS.test],
])("a build of channel %s (development bundle: %s) sends to its source", (channel, dev, key) => {
    expect(writeKeyFor(channel, dev)).toBe(key);
});

const event: QueuedEvent = {
    messageId: "m1",
    event: "Pages Read",
    properties: { pages: 2 },
    timestamp: "2026-12-19T10:00:00.000Z",
    build: { version: "0.1.0", build: "3" },
};
const contextFor = ({ version, build }: { version: string; build: string }) => ({ app: { version, build } });

test("a batch is one Segment track message for each event, with the installation's id and the context of the build that made it", () => {
    expect(segmentBatch([event], "anon", contextFor, new Date("2026-12-19T10:00:05Z"))).toEqual({
        batch: [
            {
                type: "track",
                messageId: "m1",
                event: "Pages Read",
                properties: { pages: 2 },
                timestamp: "2026-12-19T10:00:00.000Z",
                anonymousId: "anon",
                context: { app: { version: "0.1.0", build: "3" }, traits: { anonymousId: "anon" } },
                integrations: {},
            },
        ],
        sentAt: "2026-12-19T10:00:05.000Z",
    });
});

describe("postBatch", () => {
    const body = segmentBatch([event], "anon", contextFor, new Date());
    const answering = (status: number) =>
        vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(null, { status }));

    afterEach(() => vi.restoreAllMocks());

    test("posts the batch as JSON to Bloom Library's proxy for Segment, with the write key as the user name", async () => {
        const fetchFn = answering(200);
        await postBatch(fetchFn as typeof fetch, "key", body);

        const [url, init] = fetchFn.mock.calls[0];
        expect(url).toBe("https://analytics.bloomlibrary.org/v1/import");
        expect(init?.method).toBe("POST");
        expect(init?.headers).toMatchObject({
            "Content-Type": "application/json",
            Authorization: `Basic ${btoa("key:")}`,
        });
        expect(JSON.parse(String(init?.body))).toEqual(body);
    });

    test.each([408, 429, 500, 503])("rejects when the service answers %i, so that the events wait", async (status) => {
        await expect(postBatch(answering(status) as typeof fetch, "key", body)).rejects.toThrow(String(status));
    });

    test("rejects when the device is offline", async () => {
        const offline = vi.fn(async () => {
            throw new TypeError("Network request failed");
        });
        await expect(postBatch(offline as typeof fetch, "key", body)).rejects.toThrow("Network");
    });

    test.each([400, 413])("drops a batch that the service refuses with %i, which would be refused every time", async (status) => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        await expect(postBatch(answering(status) as typeof fetch, "key", body)).resolves.toBeUndefined();
        expect(warn).toHaveBeenCalledOnce();
    });
});

test("the Stats ID's identify and group calls are Segment's identify and group messages, and each message names its user, also in its context's traits, as Segment's library does", () => {
    const base = { properties: {}, timestamp: event.timestamp, build: event.build, userId: "Ghana-tab-7" };
    const batch = segmentBatch(
        [
            { ...base, messageId: "m1", event: "identify", type: "identify" },
            { ...base, messageId: "m2", event: "group", type: "group", groupId: "Ghana" },
            { ...base, messageId: "m3", event: "Pages Read" },
        ],
        "anon",
        contextFor,
        new Date()
    ).batch;
    const traits = { anonymousId: "anon", userId: "Ghana-tab-7" };
    expect(batch[0]).toMatchObject({ type: "identify", userId: "Ghana-tab-7", anonymousId: "anon", traits });
    expect(batch[0]).not.toHaveProperty("event");
    expect(batch[1]).toMatchObject({ type: "group", groupId: "Ghana", userId: "Ghana-tab-7", traits: {} });
    expect(batch[2]).toMatchObject({ type: "track", event: "Pages Read", userId: "Ghana-tab-7" });
    for (const message of batch) expect(message.context.traits).toEqual(traits);
});
