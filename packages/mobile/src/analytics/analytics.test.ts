import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { createAnalyticsClient, sendAllEvents, setAnalyticsClient, track } from "./analytics";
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
});

test("track sends the event with its name, properties, time and an id of its own", async () => {
    setAnalyticsClient(client());
    track("Download Book", { title: "Moon" });
    track("Application Opened");

    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent).toEqual([
        {
            messageId: "id-1",
            event: "Download Book",
            properties: { title: "Moon" },
            timestamp: "2026-12-19T10:00:00.000Z",
        },
        {
            messageId: "id-2",
            event: "Application Opened",
            properties: {},
            timestamp: "2026-12-19T10:00:00.000Z",
        },
    ]);
});

test("an event tracked offline waits, and sendAll sends it once the service can be reached", async () => {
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

test("before analytics starts, track does nothing and sendAll says that nothing was sent", async () => {
    track("Application Opened");
    expect(await sendAllEvents()).toBe(false);
    expect(sent).toEqual([]);
});
