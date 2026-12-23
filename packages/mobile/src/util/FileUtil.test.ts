import { beforeEach, expect, test, vi } from "vite-plus/test";

const copies: { from: string; to: string }[] = [];
// The folders that exist, and the ones created, for newCacheFolder.
const folders = new Set<string>();
const created: string[] = [];
const deleted: string[] = [];

vi.mock("expo-asset", () => ({ Asset: class {} }));
vi.mock("../constants/Locations", () => ({ Locations: { CacheFolder: "file:///cache/" } }));
vi.mock("expo-file-system", () => ({
    Directory: class {
        constructor(public uri: string) {}
        create() {
            folders.add(this.uri);
            created.push(this.uri);
        }
        delete() {
            folders.delete(this.uri);
            deleted.push(this.uri);
        }
    },
    Paths: {
        info: (path: string) => ({ exists: folders.has(path), isDirectory: true }),
    },
    File: class {
        constructor(public uri: string) {}
        async copy(destination: { uri: string }) {
            copies.push({ from: this.uri, to: destination.uri });
        }
    },
}));

const { copyAssetAsync, newCacheFolder } = await import("./FileUtil");

const to = "file:///data/cache/www/bloom-reader-against-dark.png";

/** Imitates expo-asset: downloadAsync does nothing when the asset says it is downloaded already. */
function fakeAsset(localUri: string) {
    const asset = {
        name: "bloom-reader-against-dark",
        localUri,
        downloaded: true,
        downloadAsync: vi.fn(async () => {
            if (!asset.downloaded) {
                asset.localUri = "file:///data/cache/ExponentAsset-1.png";
                asset.downloaded = true;
            }
            return asset;
        }),
    };
    return asset;
}

beforeEach(() => {
    copies.length = 0;
    folders.clear();
});

test("copies an Android drawable image from a file, not from its resource name", async () => {
    // When expo-updates does not serve the assets, expo-asset gives an Android image's drawable resource name as its
    // localUri.
    const asset = fakeAsset("assets_webdist_bloomreaderagainstdark");

    await copyAssetAsync({
        asset: asset as never,
        to,
    });

    expect(copies).toEqual([
        {
            from: "file:///data/cache/ExponentAsset-1.png",
            to,
        },
    ]);
});

test("copies an asset that is already in a file from that file", async () => {
    const asset = fakeAsset("file:///data/.expo-internal/abc.png");

    await copyAssetAsync({
        asset: asset as never,
        to,
    });

    expect(copies).toEqual([
        { from: "file:///data/.expo-internal/abc.png", to },
    ]);
});

test("removes the folders that an earlier run left, and none of this run's, which an import may still use", async () => {
    vi.resetModules();
    const { newCacheFolder: newFolder, removeLeftoverCacheFolders: removeLeftovers } = await import("./FileUtil");
    folders.add("file:///cache/import").add("file:///cache/wifi").add("file:///cache/www");
    deleted.length = 0;
    removeLeftovers();
    expect(deleted).toEqual(["file:///cache/import", "file:///cache/wifi"]);

    newFolder("import");
    folders.add("file:///cache/import").add("file:///cache/unzipped");
    deleted.length = 0;
    removeLeftovers();
    expect(deleted).toEqual(["file:///cache/unzipped"]);
});

test("gives a new, empty cache folder for each call, numbered for each parent", () => {
    // A folder left by an earlier run of the app, which still holds its files.
    folders.add("file:///cache/wifi/1");
    created.length = 0;
    deleted.length = 0;

    const first = newCacheFolder("wifi");
    const second = newCacheFolder("wifi");
    const other = newCacheFolder("import");

    expect([first, second, other]).toEqual(["file:///cache/wifi/1", "file:///cache/wifi/2", "file:///cache/import/1"]);
    // The leftover folder was deleted, so its files are gone, and each folder was made.
    expect(deleted).toEqual(["file:///cache/wifi/1"]);
    expect(created).toEqual([first, second, other]);
});
