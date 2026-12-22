import { expect, test } from "vite-plus/test";
import { keepSampleBooksOfEarlierBuilds, SAMPLE_BOOKS_HASH_KEY } from "./sampleBooksMarker";

function fakeStorage(entries: Record<string, string>) {
    const map = new Map(Object.entries(entries));
    return {
        map,
        getItem: async (key: string) => map.get(key) ?? null,
        setItem: async (key: string, value: string) => void map.set(key, value),
        removeItem: async (key: string) => void map.delete(key),
    };
}

test("an update from a build that kept the app version records the sample book as copied in, so it is not copied again", async () => {
    const storage = fakeStorage({ "bloomreader.sampleBooksAppVersion": "1.2.3" });
    await keepSampleBooksOfEarlierBuilds(storage, "moon-hash");
    expect(Object.fromEntries(storage.map)).toEqual({ [SAMPLE_BOOKS_HASH_KEY]: "moon-hash" });
});

test("a new install records nothing, so the sample book is copied in", async () => {
    const storage = fakeStorage({});
    await keepSampleBooksOfEarlierBuilds(storage, "moon-hash");
    expect(storage.map.size).toBe(0);
});
