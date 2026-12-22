import { beforeEach, expect, test, vi } from "vite-plus/test";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));
vi.mock("expo-file-system", () => ({ File: class {}, Paths: { document: { uri: "file:///documents" } } }));
vi.mock("../util/FileUtil", () => ({ ensureFolder: () => {} }));

const { createQueueFiles } = await import("./queueFiles");
const { createEventQueue } = await import("./eventQueue");

let files: Map<string, string>;
let earlier: Map<string, string>;
let device: import("./queueFiles").QueueFilesDevice;

beforeEach(() => {
    files = new Map();
    earlier = new Map();
    device = {
        read: async (name) => files.get(name) ?? null,
        write: async (name, text) => {
            files.set(name, text);
        },
        replace: async (from, to) => {
            files.set(to, files.get(from)!);
            files.delete(from);
        },
        earlier: {
            getItem: async (key) => earlier.get(key) ?? null,
            setItem: async (key, value) => {
                earlier.set(key, value);
            },
            removeItem: vi.fn(async (key: string) => {
                earlier.delete(key);
            }),
        },
    };
});

const event = (n: number) => ({
    messageId: `m${n}`,
    event: "Pages Read",
    // About the size of a Pages Read with its location, as queued.
    properties: { padding: "x".repeat(2000) },
    timestamp: "2026-12-19T00:00:00.000Z",
    build: { version: "0.1.0", build: "1" },
});

test("a full queue of 1000 events, more than one AsyncStorage value can read back, goes whole to the queue's file, not to AsyncStorage, and the next run reads it", async () => {
    const storage = createQueueFiles(device);
    const queue = createEventQueue({ storage, storageKey: "queue", send: async () => {} });
    for (let n = 0; n < 1001; n++) await queue.add(event(n));
    expect(files.get("queue")!.length).toBeGreaterThan(2 * 1024 * 1024);
    expect(earlier.size).toBe(0);

    const nextRun = createEventQueue({ storage: createQueueFiles(device), storageKey: "queue", send: async () => {} });
    expect(await nextRun.size()).toBe(1000);
});

test("a queue that an earlier build kept in AsyncStorage is read, and moves to its file when it is next saved", async () => {
    earlier.set("queue", JSON.stringify([event(1)]));
    const storage = createQueueFiles(device);
    const queue = createEventQueue({ storage, storageKey: "queue", send: async () => {} });
    expect(await queue.size()).toBe(1);
    await queue.add(event(2));
    await queue.add(event(3));
    expect(JSON.parse(files.get("queue")!).map((e: { messageId: string }) => e.messageId)).toEqual(["m1", "m2", "m3"]);
    expect(earlier.has("queue")).toBe(false);
    // AsyncStorage is cleared once, not at every save.
    expect(device.earlier.removeItem).toHaveBeenCalledOnce();
});

test("a run that finds no queue in AsyncStorage does not touch it", async () => {
    const queue = createEventQueue({ storage: createQueueFiles(device), storageKey: "queue", send: async () => {} });
    await queue.add(event(1));
    expect(device.earlier.removeItem).not.toHaveBeenCalled();
});

test("a queue whose save stopped after the old file went, before the new one took its place, is read from the new one", async () => {
    const queue = createEventQueue({ storage: createQueueFiles(device), storageKey: "queue", send: async () => {} });
    await queue.add(event(1));
    // As on Android, where the move deletes the file that it replaces before it renames.
    const replace = device.replace;
    device.replace = async (_from, to) => {
        files.delete(to);
        throw new Error("The app stopped.");
    };
    await queue.add(event(2)).catch(() => {});

    device.replace = replace;
    const nextRun = createEventQueue({ storage: createQueueFiles(device), storageKey: "queue", send: async () => {} });
    expect(await nextRun.size()).toBe(2);
    // In place, so that the next save cannot lose it.
    expect([...files.keys()]).toEqual(["queue"]);
});

test("a first save that stopped while it wrote leaves the queue that an earlier build kept in AsyncStorage to be read", async () => {
    earlier.set("queue", JSON.stringify([event(1), event(2)]));
    files.set("queue.new", '[{"messageId":"m1","ev');

    const nextRun = createEventQueue({ storage: createQueueFiles(device), storageKey: "queue", send: async () => {} });
    expect(await nextRun.size()).toBe(2);
});
