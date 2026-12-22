import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));
vi.mock("expo", () => ({ requireOptionalNativeModule: () => null }));
vi.mock("expo-constants", () => ({ default: {} }));
vi.mock("expo-file-system", () => ({ Directory: class {}, File: class {} }));
vi.mock("../util/ErrorLog", () => ({
    logError: vi.fn(),
    errorWithStack: (e: unknown) => String(e),
}));
vi.mock("../util/fileDisplayName", () => ({ fileDisplayName: (uri: string) => uri }));
vi.mock("../constants/Locations", () => ({ Locations: { BooksFolder: "file:///data/documents/Books" } }));

const { bloomExternalDocument, bloomExternalTree, createSdCardBooks, isReadInPlace } = await import("./sdCard");
type SdCardDevice = import("./sdCard").SdCardDevice;

const TREE = "content://com.android.externalstorage.documents/tree/1DE5-2C02%3ABloomExternal";
const DOC = `${TREE}/document/1DE5-2C02%3ABloomExternal`;
const PRIVATE = "file:///storage/1DE5-2C02/Android/data/org.sil.bloom.reader.preview/files/Books";

/** A fake card: what `sdCardBooks` says, the folders the app may read, and each folder's files and subfolders. */
function fakeDevice() {
    const state = {
        privateBooksFolder: null as string | null,
        bloomExternalVolume: "1DE5-2C02" as string | null,
        readable: new Set<string>(),
        folders: new Map<string, { folders: string[]; files: string[] }>(),
        // The folder that the user picks, which the app may read from then on, or undefined for none.
        picks: TREE as string | undefined,
    };
    const pickFolder = vi.fn(async (_initialUri: string) => {
        if (state.picks) state.readable.add(state.picks);
        return state.picks;
    });
    const device: SdCardDevice = {
        sdCardBooks: () => ({
            privateBooksFolder: state.privateBooksFolder,
            bloomExternalVolume: state.bloomExternalVolume,
        }),
        canRead: (tree) => state.readable.has(tree),
        list: (folder) => {
            const listing = state.folders.get(folder);
            if (!listing) throw new Error(`No folder ${folder}`);
            return listing;
        },
        pickFolder,
    };
    return { state, device, pickFolder };
}

let fake: ReturnType<typeof fakeDevice>;
let sd: ReturnType<typeof createSdCardBooks>;
beforeEach(() => {
    fake = fakeDevice();
    sd = createSdCardBooks(fake.device);
});

test("the card's BloomExternal folder is named as the existing Bloom Reader names it", () => {
    expect(bloomExternalTree("1DE5-2C02")).toBe(TREE);
    expect(bloomExternalDocument("1DE5-2C02")).toBe(
        "content://com.android.externalstorage.documents/document/1DE5-2C02%3ABloomExternal"
    );
});

describe("the offer of 'Show Books on SD Card'", () => {
    test("stands while the card has a BloomExternal folder that the app may not read", async () => {
        await expect(sd.getOffer()).resolves.toEqual({ offer: true });
    });

    test.each([
        ["the app may read the folder", () => fake.state.readable.add(TREE)],
        ["the card has no BloomExternal folder, or there is no card", () => (fake.state.bloomExternalVolume = null)],
        ["the app has its own Books folder on the card", () => (fake.state.privateBooksFolder = PRIVATE)],
    ])("does not stand when %s", async (_case, arrange) => {
        arrange();
        await expect(sd.getOffer()).resolves.toEqual({ offer: false });
    });
});

describe("showing the books", () => {
    test("opens the folder picker at BloomExternal, then lists the books, and the offer ends", async () => {
        const listBooks = vi.fn(async () => {});
        await expect(sd.showBooks(listBooks)).resolves.toEqual({ offer: false });
        expect(fake.pickFolder).toHaveBeenCalledExactlyOnceWith(bloomExternalDocument("1DE5-2C02"));
        expect(listBooks).toHaveBeenCalledOnce();
    });

    test.each([
        ["the user picks no folder", undefined],
        ["the user picks another folder", "content://com.android.externalstorage.documents/tree/1DE5-2C02%3ADownload"],
    ])("when %s, lists nothing and the offer stands", async (_case, picks) => {
        fake.state.picks = picks;
        const listBooks = vi.fn(async () => {});
        await expect(sd.showBooks(listBooks)).resolves.toEqual({ offer: true });
        expect(listBooks).not.toHaveBeenCalled();
    });
});

describe("the files on the card", () => {
    test("are none while the app may not read BloomExternal", () => {
        fake.state.folders.set(TREE, { folders: [], files: [`${DOC}%2FMoon.bloompub`] });
        expect(sd.files()).toEqual([]);
    });

    test("are the books and shelves in BloomExternal and all its folders, once the app may read it", () => {
        fake.state.readable.add(TREE);
        fake.state.folders.set(TREE, {
            folders: [`${DOC}%2FBirds`],
            files: [`${DOC}%2FMoon.bloompub`, `${DOC}%2Fnotes.txt`, `${DOC}%2FAnimals.bloomshelf`],
        });
        fake.state.folders.set(`${DOC}%2FBirds`, { folders: [], files: [`${DOC}%2FBirds%2FOwl.bloomd`] });
        expect(sd.files()).toEqual([
            `${DOC}%2FMoon.bloompub`,
            `${DOC}%2FAnimals.bloomshelf`,
            `${DOC}%2FBirds%2FOwl.bloomd`,
        ]);
    });

    test("are those in the app's own Books folder on the card, when it has one, and not those in BloomExternal", () => {
        fake.state.privateBooksFolder = PRIVATE;
        fake.state.readable.add(TREE);
        fake.state.folders.set(PRIVATE, { folders: [], files: [`${PRIVATE}/Sun.bloompub`] });
        fake.state.folders.set(TREE, { folders: [], files: [`${DOC}%2FMoon.bloompub`] });
        expect(sd.files()).toEqual([`${PRIVATE}/Sun.bloompub`]);
    });

    test("leave out a folder that cannot be read, and keep the rest", () => {
        fake.state.readable.add(TREE);
        fake.state.folders.set(TREE, { folders: [`${DOC}%2FGone`], files: [`${DOC}%2FMoon.bloompub`] });
        expect(sd.files()).toEqual([`${DOC}%2FMoon.bloompub`]);
    });
});

test.each([
    ["file:///data/documents/Books/The%20Moon.bloompub", false],
    ["file:///data/documents/Books/Animals.bloomshelf", false],
    [`${DOC}%2FMoon.bloompub`, true],
    [`${PRIVATE}/Sun.bloompub`, true],
    ["file:///data/documents/Books2/Moon.bloompub", true],
])("%s is read in place: %s", (path, expected) => {
    expect(isReadInPlace(path)).toBe(expected);
});
