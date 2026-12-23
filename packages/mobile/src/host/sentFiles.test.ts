import type { Arrival } from "bloom-reader-shared/bridge/contract";
import type { RemovableKeyValueStorage } from "bloom-reader-shared/util/keyValueStorage";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { createSentFiles, isInboxCopy } from "./sentFiles";

const added: Arrival = { outcome: "bundleAdded" };
let device: {
    importFile: ReturnType<typeof vi.fn<(url: string) => Promise<Arrival>>>;
    fileSent: ReturnType<typeof vi.fn<(arrival: Arrival) => void>>;
    removeCopy: ReturnType<typeof vi.fn<(url: string) => void>>;
    showBookList: ReturnType<typeof vi.fn<() => void>>;
    activityRecreated: () => boolean;
    takeSentUrls: () => string[] | undefined;
    storage: RemovableKeyValueStorage;
};

beforeEach(() => {
    const stored = new Map<string, string>();
    device = {
        importFile: vi.fn(async () => added),
        fileSent: vi.fn(),
        removeCopy: vi.fn(),
        showBookList: vi.fn(),
        activityRecreated: () => false,
        takeSentUrls: () => undefined,
        storage: {
            getItem: async (key) => stored.get(key) ?? null,
            setItem: async (key, value) => void stored.set(key, value),
            removeItem: async (key) => void stored.delete(key),
        },
    };
});

test("the file that started the app is added and kept for the book list, which is already in front", async () => {
    await createSentFiles(device).appStarted("content://chat/1");
    expect(device.importFile.mock.calls).toEqual([["content://chat/1"]]);
    expect(device.fileSent.mock.calls).toEqual([[added]]);
    expect(device.showBookList).not.toHaveBeenCalled();
});

test("the file that started the app is not added again when Android recreates the activity, but a file sent then is", async () => {
    await createSentFiles(device).appStarted("content://chat/1");
    device.importFile.mockClear();
    device.activityRecreated = () => true;
    const files = createSentFiles(device);
    await files.appStarted("content://chat/1");
    expect(device.importFile).not.toHaveBeenCalled();
    await files.received("content://chat/2");
    expect(device.importFile.mock.calls).toEqual([["content://chat/2"]]);
});

test("the file that started the app is added when Android recreates the activity after it ended the app during the import", async () => {
    // The same file was added at an earlier start.
    await createSentFiles(device).appStarted("content://chat/1");
    // The app ends during the import, so nothing after it runs.
    device.importFile.mockReturnValueOnce(new Promise(() => {}));
    createSentFiles(device).appStarted("content://chat/1");
    await vi.waitFor(() => expect(device.importFile).toHaveBeenCalledTimes(2));

    device.activityRecreated = () => true;
    await createSentFiles(device).appStarted("content://chat/1");
    expect(device.importFile).toHaveBeenCalledTimes(3);
});

test("the file that started the app is added also when the storage fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fail = async () => {
        throw new Error("database or disk is full");
    };
    device.storage = { getItem: fail, setItem: fail, removeItem: fail };
    device.activityRecreated = () => true;
    await createSentFiles(device).appStarted("content://chat/1");
    expect(device.fileSent.mock.calls).toEqual([[added]]);
});

test("a file sent while the app runs brings the book list to the front, and is added and kept for it", async () => {
    await createSentFiles(device).received("file:///sdcard/Download/Moon.bloompub");
    expect(device.showBookList).toHaveBeenCalledOnce();
    expect(device.importFile.mock.calls).toEqual([["file:///sdcard/Download/Moon.bloompub"]]);
    expect(device.fileSent.mock.calls).toEqual([[added]]);
});

test("a file sent after Android ended the app, which comes before the app listens, is added in place of the one before it", async () => {
    await createSentFiles(device).appStarted("content://chat/1");
    device.importFile.mockClear();
    // Android recreates the activity with the first file, and then gives it the new one.
    device.activityRecreated = () => true;
    const sent = ["content://chat/2"];
    device.takeSentUrls = () => sent.splice(0);
    const files = createSentFiles(device);
    await files.appStarted("content://chat/1");
    await files.received();
    expect(device.showBookList).toHaveBeenCalledOnce();
    expect(device.importFile.mock.calls).toEqual([["content://chat/2"]]);

    // An event of the same file, which the app has taken already, does not add it again.
    await files.received("content://chat/2");
    expect(device.importFile).toHaveBeenCalledOnce();
});

test("two files that wait for the app are added one at a time, in the order that they came", async () => {
    device.takeSentUrls = () => ["content://chat/1", "content://chat/2"];
    let endFirst!: (arrival: Arrival) => void;
    device.importFile.mockReturnValueOnce(new Promise((resolve) => (endFirst = resolve)));
    const received = createSentFiles(device).received();
    await vi.waitFor(() => expect(device.importFile).toHaveBeenCalled());
    expect(device.importFile.mock.calls).toEqual([["content://chat/1"]]);
    endFirst(added);
    await received;
    expect(device.importFile.mock.calls).toEqual([["content://chat/1"], ["content://chat/2"]]);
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

test("the system's copy of a sent file is deleted once the file has been added, and also when it cannot be added", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const files = createSentFiles(device);
    device.importFile.mockImplementationOnce(async () => {
        expect(device.removeCopy).not.toHaveBeenCalled();
        return added;
    });
    await files.appStarted("file:///documents/Inbox/Moon.bloompub");
    device.importFile.mockRejectedValueOnce(new Error("no such file"));
    await files.received("file:///documents/Inbox/Owl.bloompub");
    expect(device.removeCopy.mock.calls).toEqual([
        ["file:///documents/Inbox/Moon.bloompub"],
        ["file:///documents/Inbox/Owl.bloompub"],
    ]);
});

const iosDocuments = "file:///var/mobile/Containers/Data/Application/0C6A/Documents/";
test.each([
    [`${iosDocuments}Inbox/Moon.bloompub`, iosDocuments, true],
    ["file:///private/var/mobile/Containers/Data/Application/0C6A/Documents/Inbox/Moon.bloompub", iosDocuments, true],
    // Not a copy: a file elsewhere, which may be the user's own.
    [`${iosDocuments}Moon.bloompub`, iosDocuments, false],
    ["file:///private/var/mobile/Library/Mobile%20Documents/Inbox/Moon.bloompub", iosDocuments, false],
    // Paths that lead out of the Inbox, or name a folder.
    [`${iosDocuments}Inbox/../Books/Moon.bloompub`, iosDocuments, false],
    [`${iosDocuments}Inbox/..%2FBooks%2FMoon.bloompub`, iosDocuments, false],
    [`${iosDocuments}Inbox/%2E%2E`, iosDocuments, false],
    [`${iosDocuments}Inbox/`, iosDocuments, false],
    ["file:///sdcard/Documents/Inbox/Moon.bloompub", "file:///data/user/0/org.sil.bloom.reader.preview/files/", false],
    ["content://chat/Documents/Inbox/1", iosDocuments, false],
])("%s, with the app's documents in %s, is the system's copy: %s", (url, documents, isCopy) => {
    expect(isInboxCopy(url, documents)).toBe(isCopy);
});
