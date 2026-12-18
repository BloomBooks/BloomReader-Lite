import { beforeEach, expect, test, vi } from "vite-plus/test";

const copies: { from: string; to: string }[] = [];

vi.mock("expo-asset", () => ({ Asset: class {} }));
vi.mock("expo-file-system", () => ({
    Directory: class {},
    Paths: {},
    File: class {
        constructor(public uri: string) {}
        async copy(destination: { uri: string }) {
            copies.push({ from: this.uri, to: destination.uri });
        }
    },
}));

const { copyAssetAsync } = await import("./FileUtil");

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
