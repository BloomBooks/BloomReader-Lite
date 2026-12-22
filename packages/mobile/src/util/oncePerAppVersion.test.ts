import { beforeEach, expect, test, vi } from "vite-plus/test";

const { stored, constants } = vi.hoisted(() => ({
    stored: new Map<string, string>(),
    constants: { expoConfig: { version: "1.0" } },
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
    default: {
        getItem: async (key: string) => stored.get(key) ?? null,
        setItem: async (key: string, value: string) => {
            stored.set(key, value);
        },
        removeItem: async (key: string) => void stored.delete(key),
    },
}));
vi.mock("expo-constants", () => ({ default: constants }));

import { oncePerAppVersion, oncePerValue } from "./oncePerAppVersion";

const task = vi.fn(async () => {});

beforeEach(() => {
    stored.clear();
    task.mockClear();
    constants.expoConfig.version = "1.0";
});

test("the first run after an install runs the task", async () => {
    await oncePerAppVersion("key", task);
    expect(task).toHaveBeenCalledOnce();
});

test("a later run of the same version does not run the task again", async () => {
    await oncePerAppVersion("key", task);
    await oncePerAppVersion("key", task);
    expect(task).toHaveBeenCalledOnce();
});

test("the first run after an update runs the task again", async () => {
    await oncePerAppVersion("key", task);
    constants.expoConfig.version = "1.1";
    await oncePerAppVersion("key", task);
    expect(task).toHaveBeenCalledTimes(2);
});

test("a task that fails runs again on the next launch", async () => {
    task.mockRejectedValueOnce(new Error("disk full"));
    await expect(oncePerAppVersion("key", task)).rejects.toThrow("disk full");
    await oncePerAppVersion("key", task);
    expect(task).toHaveBeenCalledTimes(2);
});

test("a run of the same version runs the task again when what it made is gone", async () => {
    await oncePerAppVersion("key", task, () => true);
    await oncePerAppVersion("key", task, () => true);
    await oncePerAppVersion("key", task, () => false);
    expect(task).toHaveBeenCalledTimes(2);
});

test("a task tied to a value runs again only when the value changes, whatever the app's version", async () => {
    await oncePerValue("key", "hash-1", task);
    constants.expoConfig.version = "1.1";
    await oncePerValue("key", "hash-1", task);
    expect(task).toHaveBeenCalledOnce();
    await oncePerValue("key", "hash-2", task);
    expect(task).toHaveBeenCalledTimes(2);
});

test("a run that stops while it does the task again leaves it to the next run, though what it made half is there", async () => {
    await oncePerValue("key", "hash-1", task, () => true);
    // The app stops during the task, so nothing after it runs.
    oncePerValue("key", "hash-1", () => new Promise(() => {}), () => false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await oncePerValue("key", "hash-1", task, () => true);
    expect(task).toHaveBeenCalledTimes(2);
});
