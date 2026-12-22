import { describe, expect, test, vi } from "vite-plus/test";
import { BloomFolderDevice, createBloomFolder, OLD_BLOOM_FOLDER_TREE } from "./bloomFolder";

const FILES = "file:///storage/emulated/0/Bloom";

function fakeDevice(apiLevel: number, options: { permission?: boolean; grants?: boolean; picked?: boolean } = {}) {
    const state = { permission: options.permission ?? false };
    const device = {
        apiLevel,
        exists: () => true,
        fileUrl: () => FILES,
        hasStoragePermission: async () => state.permission,
        requestStoragePermission: vi.fn(async () => {
            state.permission = options.grants ?? false;
            return state.permission;
        }),
        canReadTree: (uri: string) => (options.picked ?? false) && uri === OLD_BLOOM_FOLDER_TREE,
        create: vi.fn(() => {}),
    } satisfies BloomFolderDevice;
    return device;
}

describe("how the app reads the Bloom folder, as the existing Bloom Reader decides it", () => {
    test.each([
        ["Android 10 with the storage permission reads it directly", 29, { permission: true }, FILES],
        ["Android 11, upgraded with the permission, keeps reading it directly", 30, { permission: true }, FILES],
        ["Android 12 does not count the permission", 31, { permission: true }, undefined],
        ["Android 12 reads the tree that the folder picker granted", 31, { picked: true }, OLD_BLOOM_FOLDER_TREE],
        ["Android 10 without the permission reads the tree that the folder picker granted", 29, { picked: true }, OLD_BLOOM_FOLDER_TREE],
        ["nothing, without either", 29, {}, undefined],
        ["nothing off Android", 0, { permission: true }, undefined],
    ])("%s", async (_, apiLevel, options, uri) => {
        expect(await createBloomFolder(fakeDevice(apiLevel, options)).readableUri()).toBe(uri);
    });
});

test("with the storage permission, reading the folder first makes it, and through the folder picker it does not", async () => {
    const withPermission = fakeDevice(29, { permission: true });
    await createBloomFolder(withPermission).readableUri();
    expect(withPermission.create).toHaveBeenCalledOnce();
    const picked = fakeDevice(31, { picked: true });
    await createBloomFolder(picked).readableUri();
    expect(picked.create).not.toHaveBeenCalled();
});

test("the folder is made at most once in a run", async () => {
    const device = fakeDevice(29, { permission: true });
    const folder = createBloomFolder(device);
    await folder.readableUri();
    await folder.canRead();
    expect(device.create).toHaveBeenCalledOnce();
});

test.each([
    ["with the storage permission, a file in the folder", { permission: true }, `${FILES}/deviceId.json`],
    [
        "through the folder picker, a document of its tree",
        { picked: true },
        `${OLD_BLOOM_FOLDER_TREE}/document/primary%3ABloom%2FdeviceId.json`,
    ],
    ["without access, nothing", {}, undefined],
])("the URI of a file in the folder: %s", async (_, options, uri) => {
    expect(await createBloomFolder(fakeDevice(29, options)).fileUri("deviceId.json")).toBe(uri);
});

test.each([
    [FILES, true],
    [OLD_BLOOM_FOLDER_TREE, true],
    ["content://com.android.externalstorage.documents/tree/primary%3ADownload", false],
])("whether %s is the Bloom folder", (uri, isIt) => {
    expect(createBloomFolder(fakeDevice(29)).isBloomFolder(uri)).toBe(isIt);
});

test.each([
    ["chosen in the folder picker", { picked: true }, true],
    ["read with the storage permission only", { permission: true }, false],
])("whether the folder was chosen in the folder picker: %s", (_, options, chosen) => {
    expect(createBloomFolder(fakeDevice(29, options)).chosenInPicker()).toBe(chosen);
});

describe("asking for the storage permission", () => {
    test("Android 10 and earlier ask for it, and once it is granted read the folder directly", async () => {
        const device = fakeDevice(29, { grants: true });
        const folder = createBloomFolder(device);
        expect(await folder.requestPermission()).toBe(true);
        expect(await folder.readableUri()).toBe(FILES);
    });

    test("a refusal leaves the folder picker to ask", async () => {
        const device = fakeDevice(28, { grants: false });
        expect(await createBloomFolder(device).requestPermission()).toBe(false);
        expect(device.create).not.toHaveBeenCalled();
    });

    test.each([30, 34, 0])("API level %s, where Android grants no such permission, does not ask", async (apiLevel) => {
        const device = fakeDevice(apiLevel, { grants: true });
        expect(await createBloomFolder(device).requestPermission()).toBe(false);
        expect(device.requestStoragePermission).not.toHaveBeenCalled();
    });
});
