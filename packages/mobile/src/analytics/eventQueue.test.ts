import { beforeEach, expect, test, vi } from "vite-plus/test";
import { createEventQueue, QueuedEvent } from "./eventQueue";

const KEY = "queue";
let stored: Map<string, string>;
const storage = {
    getItem: async (key: string) => stored.get(key) ?? null,
    setItem: async (key: string, value: string) => {
        stored.set(key, value);
    },
};
const saved = (): string[] => JSON.parse(stored.get(KEY) ?? "[]").map((e: QueuedEvent) => e.event);

const event = (name: string): QueuedEvent => ({
    messageId: `id-${name}`,
    event: name,
    properties: {},
    timestamp: "2026-12-19T00:00:00.000Z",
    build: { version: "0.1.0", build: "1" },
});

let batches: string[][];
let online: boolean;
const send = vi.fn(async (batch: QueuedEvent[]) => {
    if (!online) throw new Error("offline");
    batches.push(batch.map((e) => e.event));
});

beforeEach(() => {
    stored = new Map();
    batches = [];
    online = true;
    send.mockClear();
});

const queue = (options: { maxEvents?: number; batchSize?: number } = {}) =>
    createEventQueue({ storage, storageKey: KEY, send, ...options });

test("keeps at most maxEvents, dropping the oldest", async () => {
    const q = queue({ maxEvents: 3 });
    for (const name of ["a", "b", "c", "d", "e"]) await q.add(event(name));

    expect(await q.size()).toBe(3);
    expect(saved()).toEqual(["c", "d", "e"]);
});

test("sends the events in the order they happened, in batches, and clears them once sent", async () => {
    const q = queue({ batchSize: 2 });
    for (const name of ["a", "b", "c", "d", "e"]) await q.add(event(name));

    expect(await q.flush()).toBe(true);

    expect(batches).toEqual([["a", "b"], ["c", "d"], ["e"]]);
    expect(await q.size()).toBe(0);
    expect(saved()).toEqual([]);
});

test("keeps the events that could not be sent, in order, and sends them on a later flush", async () => {
    const q = queue();
    await q.add(event("a"));
    await q.add(event("b"));
    online = false;

    expect(await q.flush()).toBe(false);
    expect(saved()).toEqual(["a", "b"]);

    online = true;
    await q.add(event("c"));
    expect(await q.flush()).toBe(true);
    expect(batches).toEqual([["a", "b", "c"]]);
    expect(saved()).toEqual([]);
});

test("a queue made after the app restarts sends the events that the last one saved", async () => {
    online = false;
    const before = queue();
    await before.add(event("a"));
    await before.flush();

    online = true;
    const after = queue();
    expect(await after.flush()).toBe(true);
    expect(batches).toEqual([["a"]]);
});

test("an event added while a batch is being sent waits for the next batch, and nothing is sent twice", async () => {
    const q = queue();
    await q.add(event("a"));
    let finishSend!: () => void;
    send.mockImplementationOnce(async (batch) => {
        await new Promise<void>((resolve) => (finishSend = resolve));
        batches.push(batch.map((e) => e.event));
    });

    const first = q.flush();
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    await q.add(event("b"));
    const second = q.flush();
    finishSend();

    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(batches).toEqual([["a"], ["b"]]);
    expect(saved()).toEqual([]);
});

/** A storage whose writes end only when the test ends them, and which records each write. */
function slowStorage() {
    const writes: string[][] = [];
    const finish: (() => void)[] = [];
    let fail = false;
    return {
        /** The events of each write that has started, in order. */
        writes,
        /** Ends the oldest write that still runs. */
        finishWrite: () => finish.shift()!(),
        failNextWrite: () => (fail = true),
        storage: {
            getItem: async (key: string) => stored.get(key) ?? null,
            setItem: async (key: string, value: string) => {
                writes.push(JSON.parse(value).map((e: QueuedEvent) => e.event));
                await new Promise<void>((resolve) => finish.push(resolve));
                if (fail) {
                    fail = false;
                    throw new Error("disk full");
                }
                stored.set(key, value);
            },
        },
    };
}

test("events added at once, as closing a book adds them, are saved in one write that holds them all", async () => {
    const slow = slowStorage();
    const q = createEventQueue({ storage: slow.storage, storageKey: KEY, send });

    const added = Promise.all(["a", "b", "c"].map((name) => q.add(event(name))));
    await vi.waitFor(() => expect(slow.writes).toHaveLength(1));
    slow.finishWrite();
    await added;

    expect(slow.writes).toEqual([["a", "b", "c"]]);
    expect(saved()).toEqual(["a", "b", "c"]);
});

test("events added while a write runs share the one write after it, and each add ends only when its event is saved", async () => {
    const slow = slowStorage();
    const q = createEventQueue({ storage: slow.storage, storageKey: KEY, send });

    const first = q.add(event("a"));
    await vi.waitFor(() => expect(slow.writes).toHaveLength(1));
    let laterSaved = false;
    const later = Promise.all(["b", "c", "d"].map((name) => q.add(event(name)))).then(() => (laterSaved = true));
    slow.finishWrite();
    await first;
    await vi.waitFor(() => expect(slow.writes).toHaveLength(2));
    // The first write went without them, so their adds still wait.
    expect(saved()).toEqual(["a"]);
    expect(laterSaved).toBe(false);
    slow.finishWrite();
    await later;

    expect(slow.writes).toEqual([["a"], ["a", "b", "c", "d"]]);
    expect(saved()).toEqual(["a", "b", "c", "d"]);
});

test("an event added after the last write started gets a write of its own, so the last write holds every event", async () => {
    const slow = slowStorage();
    const q = createEventQueue({ storage: slow.storage, storageKey: KEY, send });

    const first = q.add(event("a"));
    await vi.waitFor(() => expect(slow.writes).toHaveLength(1));
    const second = q.add(event("b"));
    slow.finishWrite();
    await vi.waitFor(() => expect(slow.writes).toHaveLength(2));
    // The second write has started, without "c".
    const third = q.add(event("c"));
    slow.finishWrite();
    await vi.waitFor(() => expect(slow.writes).toHaveLength(3));
    slow.finishWrite();
    await Promise.all([first, second, third]);

    expect(slow.writes.at(-1)).toEqual(["a", "b", "c"]);
    expect(saved()).toEqual(["a", "b", "c"]);
});

test("a write that fails loses no event: the next write holds its events too", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const slow = slowStorage();
    const q = createEventQueue({ storage: slow.storage, storageKey: KEY, send });

    const first = q.add(event("a"));
    await vi.waitFor(() => expect(slow.writes).toHaveLength(1));
    slow.failNextWrite();
    slow.finishWrite();
    await first;
    expect(saved()).toEqual([]);

    const second = q.add(event("b"));
    await vi.waitFor(() => expect(slow.writes).toHaveLength(2));
    slow.finishWrite();
    await second;

    expect(saved()).toEqual(["a", "b"]);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
});

test("events sent while a write waits to start leave the queue in that write", async () => {
    const slow = slowStorage();
    const q = createEventQueue({ storage: slow.storage, storageKey: KEY, send });

    const first = q.add(event("a"));
    await vi.waitFor(() => expect(slow.writes).toHaveLength(1));
    const second = q.add(event("b"));
    const flushed = q.flush();
    await vi.waitFor(() => expect(batches).toEqual([["a", "b"]]));
    slow.finishWrite();
    await vi.waitFor(() => expect(slow.writes).toHaveLength(2));
    slow.finishWrite();

    expect(await flushed).toBe(true);
    await Promise.all([first, second]);
    expect(slow.writes).toEqual([["a"], []]);
    expect(saved()).toEqual([]);
});

test("an empty queue flushes without sending", async () => {
    expect(await queue().flush()).toBe(true);
    expect(send).not.toHaveBeenCalled();
});
