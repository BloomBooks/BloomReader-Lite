import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import {
    createAnalyticsClient,
    identify,
    FLUSH_AFTER_MS,
    FLUSH_AT_EVENTS,
    sendAllEvents,
    setAnalyticsClient,
    track,
    trackWithLocation,
} from "./analytics";
import { createEventQueue, QueuedEvent } from "./eventQueue";

let stored: Map<string, string>;
let sent: QueuedEvent[];
let online: boolean;

function client() {
    let id = 0;
    const queue = createEventQueue({
        storage: {
            getItem: async (key) => stored.get(key) ?? null,
            setItem: async (key, value) => {
                stored.set(key, value);
            },
        },
        storageKey: "queue",
        send: async (batch) => {
            if (!online) throw new Error("offline");
            sent.push(...batch);
        },
    });
    return createAnalyticsClient({
        queue,
        newId: () => `id-${++id}`,
        build: { version: "0.2.0", build: "7" },
        now: () => new Date("2026-12-19T10:00:00Z"),
    });
}

beforeEach(() => {
    stored = new Map();
    sent = [];
    online = true;
    vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
    setAnalyticsClient(undefined);
    vi.restoreAllMocks();
    vi.useRealTimers();
});

test("track sends the events 30 seconds after the first, each with its name, properties, time, build and an id of its own", async () => {
    vi.useFakeTimers();
    setAnalyticsClient(client());
    track("Download Book", { title: "Moon" });
    track("Application Opened");
    await vi.advanceTimersByTimeAsync(FLUSH_AFTER_MS - 1);
    expect(sent).toEqual([]);

    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent).toEqual([
        {
            messageId: "id-1",
            event: "Download Book",
            properties: { title: "Moon" },
            timestamp: "2026-12-19T10:00:00.000Z",
            build: { version: "0.2.0", build: "7" },
        },
        {
            messageId: "id-2",
            event: "Application Opened",
            properties: {},
            timestamp: "2026-12-19T10:00:00.000Z",
            build: { version: "0.2.0", build: "7" },
        },
    ]);
});

test("track's promise resolves once the queue has saved the event", async () => {
    setAnalyticsClient(client());
    await track("Pages Read");
    expect(stored.get("queue")).toContain("Pages Read");
});

test("a send that fails is tried again 30 seconds later, until it goes", async () => {
    vi.useFakeTimers();
    setAnalyticsClient(client());
    online = false;
    track("Pages Read");
    await vi.advanceTimersByTimeAsync(FLUSH_AFTER_MS);
    await vi.advanceTimersByTimeAsync(FLUSH_AFTER_MS);
    expect(sent).toEqual([]);

    online = true;
    await vi.advanceTimersByTimeAsync(FLUSH_AFTER_MS);
    await vi.waitFor(() => expect(sent.map((e) => e.event)).toEqual(["Pages Read"]));
});

test("track sends at once when 20 events wait", async () => {
    vi.useFakeTimers();
    setAnalyticsClient(client());
    for (let i = 1; i < FLUSH_AT_EVENTS; i++) track(`event ${i}`);
    await vi.waitFor(() => expect(stored.get("queue")).toContain(`event ${FLUSH_AT_EVENTS - 1}`));
    expect(sent).toEqual([]);

    track("the last");
    await vi.waitFor(() => expect(sent).toHaveLength(FLUSH_AT_EVENTS));
});

test("an event tracked offline waits, and sendAll sends it once the service can be reached", async () => {
    vi.useFakeTimers();
    setAnalyticsClient(client());
    online = false;
    track("Pages Read", { pages: 3 });
    await vi.waitFor(() => expect(stored.get("queue")).toContain("Pages Read"));

    expect(await sendAllEvents()).toBe(false);
    online = true;
    expect(await sendAllEvents()).toBe(true);
    expect(sent.map((e) => e.event)).toEqual(["Pages Read"]);
});

test("with nothing waiting, sendAll sends Check For Sending Events, so that success means the service was reached", async () => {
    setAnalyticsClient(client());
    expect(await sendAllEvents()).toBe(true);
    expect(sent.map((e) => e.event)).toEqual(["Check For Sending Events"]);
});

test("before analytics starts, track does nothing and sendAll says that nothing waits", async () => {
    track("Application Opened");
    expect(await sendAllEvents()).toBe(true);
    expect(sent).toEqual([]);
});

test("trackWithLocation adds the location properties as the event is queued; track adds none", async () => {
    let id = 0;
    const queue = createEventQueue({
        storage: {
            getItem: async (key) => stored.get(key) ?? null,
            setItem: async (key, value) => {
                stored.set(key, value);
            },
        },
        storageKey: "queue",
        send: async (batch) => {
            sent.push(...batch);
        },
    });
    setAnalyticsClient(
        createAnalyticsClient({
            queue,
            newId: () => `id-${++id}`,
            build: { version: "0.2.0", build: "7" },
            locationProperties: async () => ({ locationSource: "gps", latitude: 1 }),
        })
    );
    await trackWithLocation("Download Book", { title: "Moon" });
    await track("Application Opened");
    expect(await sendAllEvents()).toBe(true);
    expect(sent.map((e) => [e.event, e.properties])).toEqual([
        ["Download Book", { title: "Moon", locationSource: "gps", latitude: 1 }],
        ["Application Opened", {}],
    ]);
});

test("before analytics starts, trackWithLocation does nothing", async () => {
    await trackWithLocation("Download Book");
    expect(sent).toEqual([]);
});

test("identify sends Segment's identify and group calls, and names the user in every later event, as the existing Bloom Reader's Stats ID does", async () => {
    setAnalyticsClient(client());
    await track("Before");
    await identify("Ghana", "tab-7");
    await track("After");
    expect(await sendAllEvents()).toBe(true);
    expect(sent.map(({ event, type, userId, groupId }) => ({ event, type, userId, groupId }))).toEqual([
        { event: "Before", type: undefined, userId: undefined, groupId: undefined },
        { event: "identify", type: "identify", userId: "Ghana-tab-7", groupId: undefined },
        { event: "group", type: "group", userId: "Ghana-tab-7", groupId: "Ghana" },
        { event: "After", type: undefined, userId: "Ghana-tab-7", groupId: undefined },
    ]);
});
