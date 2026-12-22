import { expect, test, vi } from "vite-plus/test";
import { removeStoredPageData } from "./storedPageData";

test("removes every book's page data and leaves the other keys", async () => {
    const stored = new Map([
        ["bloomreader.pageData:Moon.bloompub", '{"p2.answer":"B"}'],
        ["bloomreader.pageData:Owl.bloompub", "{}"],
        ["bloomreader.analytics.statsId", '{"project":"Ghana","device":"tab-7"}'],
    ]);
    const storage = {
        getAllKeys: async () => [...stored.keys()],
        multiRemove: vi.fn(async (keys: readonly string[]) => keys.forEach((key) => stored.delete(key))),
    };
    await removeStoredPageData(storage);
    expect([...stored.keys()]).toEqual(["bloomreader.analytics.statsId"]);

    await removeStoredPageData(storage);
    expect(storage.multiRemove).toHaveBeenCalledOnce();
});
