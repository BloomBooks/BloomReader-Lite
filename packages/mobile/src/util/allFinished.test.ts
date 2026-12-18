import { expect, test } from "vite-plus/test";
import { allFinished } from "./allFinished";

test("waits for a slow task after another task has failed", async () => {
    let finishSlowTask!: () => void;
    const slowTask = new Promise<void>((resolve) => (finishSlowTask = resolve));

    const result = allFinished([
        Promise.reject(new Error("copy failed")),
        slowTask,
    ]);
    let settled = false;
    result.catch(() => {}).finally(() => (settled = true));

    await new Promise((r) => setTimeout(r, 10));
    expect(settled).toBe(false);

    finishSlowTask();
    await expect(result).rejects.toThrow("copy failed");
});

test("resolves when every task succeeds", async () => {
    await expect(
        allFinished([Promise.resolve(1), Promise.resolve("a")])
    ).resolves.toBeUndefined();
});

test("rejects with the first failure in task order", async () => {
    await expect(
        allFinished([
            Promise.resolve(),
            Promise.reject(new Error("first")),
            Promise.reject(new Error("second")),
        ])
    ).rejects.toThrow("first");
});
