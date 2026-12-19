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

test("an empty queue flushes without sending", async () => {
    expect(await queue().flush()).toBe(true);
    expect(send).not.toHaveBeenCalled();
});
