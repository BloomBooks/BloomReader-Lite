import type { Arrival } from "bloom-reader-shared/bridge/contract";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { createSentFiles } from "./sentFiles";

const added: Arrival = { outcome: "bundleAdded" };
let device: {
    importFile: ReturnType<typeof vi.fn<(url: string) => Promise<Arrival>>>;
    fileSent: ReturnType<typeof vi.fn<(arrival: Arrival) => void>>;
    showBookList: ReturnType<typeof vi.fn<() => void>>;
};

beforeEach(() => {
    device = {
        importFile: vi.fn(async () => added),
        fileSent: vi.fn(),
        showBookList: vi.fn(),
    };
});

test("the file that started the app is added and kept for the book list, which is already in front", async () => {
    await createSentFiles(device).appStarted("content://chat/1");
    expect(device.importFile.mock.calls).toEqual([["content://chat/1"]]);
    expect(device.fileSent.mock.calls).toEqual([[added]]);
    expect(device.showBookList).not.toHaveBeenCalled();
});

test("a file sent while the app runs brings the book list to the front, and is added and kept for it", async () => {
    await createSentFiles(device).received("file:///sdcard/Download/Moon.bloompub");
    expect(device.showBookList).toHaveBeenCalledOnce();
    expect(device.importFile.mock.calls).toEqual([["file:///sdcard/Download/Moon.bloompub"]]);
    expect(device.fileSent.mock.calls).toEqual([[added]]);
});

test.each([null, "exp+bloom-reader://expo-development-client/?url=x"])(
    "a URL that is not a file (%s) changes nothing",
    async (url) => {
        const files = createSentFiles(device);
        await files.appStarted(url);
        if (url) await files.received(url);
        expect(device.importFile).not.toHaveBeenCalled();
        expect(device.showBookList).not.toHaveBeenCalled();
    }
);
