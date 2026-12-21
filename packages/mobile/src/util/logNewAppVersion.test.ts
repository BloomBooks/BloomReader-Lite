import { expect, test, vi } from "vite-plus/test";

const { written, oncePerAppVersion } = vi.hoisted(() => ({
    written: [] as string[],
    oncePerAppVersion: vi.fn(async (_key: string, task: () => Promise<void>) => task()),
}));
vi.mock("./appVersion", () => ({ appVersion: () => "3.4.0" }));
vi.mock("./ErrorLog", () => ({ writeToErrorLog: (message: string) => written.push(message) }));
vi.mock("./oncePerAppVersion", () => ({ oncePerAppVersion }));

import { logNewAppVersion } from "./logNewAppVersion";

test("the app's version is written to the error log once for each version", async () => {
    await logNewAppVersion();
    expect(oncePerAppVersion).toHaveBeenCalledWith("bloomreader.errorLogAppVersion", expect.any(Function));
    expect(written).toEqual(["Bloom Reader version 3.4.0 started for the first time."]);
});
