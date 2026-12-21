import { expect, test } from "vite-plus/test";
import { serialQueue } from "./serialQueue";

test("each task starts when the one before has ended, and a failed task neither stops the next nor hides its error", async () => {
    const run = serialQueue();
    const steps: string[] = [];
    let endFirst!: () => void;

    const first = run(
        () =>
            new Promise<string>((resolve) => {
                steps.push("first starts");
                endFirst = () => {
                    steps.push("first ends");
                    resolve("first");
                };
            })
    );
    const second = run(async () => {
        steps.push("second runs");
        throw new Error("second failed");
    });
    const third = run(async () => {
        steps.push("third runs");
        return "third";
    });

    await Promise.resolve();
    expect(steps).toEqual(["first starts"]);
    endFirst();

    await expect(first).resolves.toBe("first");
    await expect(second).rejects.toThrow("second failed");
    await expect(third).resolves.toBe("third");
    expect(steps).toEqual(["first starts", "first ends", "second runs", "third runs"]);
});
