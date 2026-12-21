import { expect, test, vi } from "vite-plus/test";
import type { Book } from "../models/BookOrShelf";
import { createArrivals } from "./arrivals";

const book = (id: string): Book => ({
    id,
    title: id,
    allTitles: {},
    features: [],
    hasThumbnail: false,
    modifiedAt: 0,
    tags: [],
});

test("each arrival is announced, and given once, oldest first", () => {
    const announce = vi.fn();
    const arrivals = createArrivals(announce);
    expect(arrivals.take()).toEqual([]);

    arrivals.fileSent({ outcome: "added", item: book("sent") });
    arrivals.fileSent({ outcome: "failed", fileName: "photo.jpg", problem: "notBloomFile" });
    expect(announce).toHaveBeenCalledTimes(2);

    expect(arrivals.take()).toEqual([
        { outcome: "added", item: book("sent") },
        { outcome: "failed", fileName: "photo.jpg", problem: "notBloomFile" },
    ]);
    expect(arrivals.take()).toEqual([]);
});

test("only the newest book from the Bloom folder waits, and the files that other apps sent stay", () => {
    const arrivals = createArrivals(() => {});
    arrivals.bloomFolderBookAdded(book("first"));
    arrivals.fileSent({ outcome: "bundleAdded" });
    arrivals.bloomFolderBookAdded(book("second"));

    expect(arrivals.take()).toEqual([
        { outcome: "bundleAdded" },
        { outcome: "added", item: book("second") },
    ]);
});
