import type { Book } from "bloom-reader-shared/models/BookOrShelf";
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
vi.mock("./addToCollection", () => ({}));
vi.mock("../constants/Locations", () => ({ Locations: { BooksFolder: "file:///books" } }));

const { createLostBooksFinder } = await import("./lostBooks");
const { OLD_BLOOM_FOLDER_DOCUMENT, OLD_BLOOM_FOLDER_TREE } = await import("./bloomFolder");
type LostBooksDevice = import("./lostBooks").LostBooksDevice;
type Imported = import("bloom-reader-shared/backend/openFiles").Imported;

const PICKED = "content://docs/tree/sdcard%3ABooks";
// The Bloom folder as an app with the storage permission reads it.
const BLOOM_FILES = "file:///storage/emulated/0/Bloom";

/** A fake device: folders by URI, each with its files (name and time) and subfolders. */
function fakeDevice() {
    const folders = new Map<string, { files: [string, number][]; folders: string[] }>();
    const state = {
        exists: true,
        canRead: false,
        storagePermission: false,
        picked: PICKED as string | undefined,
        local: new Map<string, number>(),
        unreadable: new Set<string>(),
        releaseBuild: false,
        // When the USB marker last changed; 0 when it is not there.
        marker: 0,
        // How many files each change to the collection imported.
        changes: [] as number[],
    };
    const deleteFile = vi.fn((uri: string) => {
        const slash = uri.lastIndexOf("/");
        const folder = folders.get(uri.slice(0, slash));
        if (folder) folder.files = folder.files.filter(([name]) => name !== uri.slice(slash + 1));
    });
    const importFile = vi.fn(async (uri: string, _foundAt: number): Promise<Imported> => {
        const name = uri.slice(uri.lastIndexOf("/") + 1);
        if (state.unreadable.has(name)) return { outcome: "failed", fileName: name, problem: "unreadableBook" };
        // The copy in the books folder is newer than the file found.
        state.local.set(name, 10_000);
        return { outcome: "added", item: { id: name, title: name } as Book };
    });
    const pickFolder = vi.fn(async (_initialUri: string) => {
        if (state.picked) state.canRead ||= state.picked === OLD_BLOOM_FOLDER_TREE;
        return state.picked;
    });
    const readableUri = async () =>
        state.storagePermission ? BLOOM_FILES : state.canRead ? OLD_BLOOM_FOLDER_TREE : undefined;
    const device: LostBooksDevice = {
        bloomFolder: {
            exists: () => state.exists,
            readableUri,
            canRead: async () => (await readableUri()) !== undefined,
            isBloomFolder: (uri) => uri === OLD_BLOOM_FOLDER_TREE || uri === BLOOM_FILES,
            chosenInPicker: () => state.canRead,
        },
        pickFolder,
        list: (uri) => {
            const folder = folders.get(uri);
            if (!folder) throw new Error(`No folder ${uri}`);
            return {
                folders: folder.folders,
                files: folder.files.map(([name, modified]) => ({ uri: `${uri}/${name}`, name, modified })),
            };
        },
        localFiles: () => new Map(state.local),
        importFile,
        modifiedOf: (uri) => {
            const slash = uri.lastIndexOf("/");
            const files = folders.get(uri.slice(0, slash))?.files ?? [];
            return files.find(([name]) => name === uri.slice(slash + 1))?.[1] ?? 0;
        },
        asOneChange: async (task) => {
            const before = importFile.mock.calls.length;
            const result = await task();
            state.changes.push(importFile.mock.calls.length - before);
            return result;
        },
        deletesFromBloomFolder: () => state.releaseBuild,
        deleteFile,
        markerModified: () => state.marker,
    };
    return { device, folders, state, importFile, pickFolder, deleteFile };
}

let fake: ReturnType<typeof fakeDevice>;
let finder: ReturnType<typeof createLostBooksFinder>;
const imported = () => fake.importFile.mock.calls.map(([uri]) => uri.slice(uri.lastIndexOf("/") + 1));

beforeEach(() => {
    fake = fakeDevice();
    finder = createLostBooksFinder(fake.device);
});

describe("finding books in a folder", () => {
    test("adds the books and shelves in the picked folder and its subfolders, and nothing else", async () => {
        fake.folders.set(PICKED, {
            files: [
                ["A.bloompub", 100],
                ["notes.txt", 100],
                ["Shelf.bloomshelf", 300],
            ],
            folders: [`${PICKED}/sub`],
        });
        fake.folders.set(`${PICKED}/sub`, { files: [["B.bloomd", 200]], folders: [] });

        const result = await finder.importLostBooks({ pickFolder: true });

        expect(fake.pickFolder).toHaveBeenCalledWith(OLD_BLOOM_FOLDER_DOCUMENT);
        expect(imported()).toEqual(["A.bloompub", "B.bloomd", "Shelf.bloomshelf"]);
        expect(fake.state.changes).toEqual([3]);
        // The newest file is the one that the book list highlights.
        expect(result).toEqual({
            outcome: "searched",
            newest: { id: "Shelf.bloomshelf", title: "Shelf.bloomshelf" },
            failed: [],
        });
    });

    test("a folder that cannot be read is skipped, and the others are searched", async () => {
        fake.folders.set(PICKED, { files: [["A.bloompub", 100]], folders: [`${PICKED}/locked`] });
        await finder.importLostBooks({ pickFolder: true });
        expect(imported()).toEqual(["A.bloompub"]);
    });

    test("a book that cannot be added is reported, and the rest are added", async () => {
        fake.folders.set(PICKED, { files: [["Bad.bloompub", 100], ["Good.bloompub", 200]], folders: [] });
        fake.state.unreadable.add("Bad.bloompub");
        const result = await finder.importLostBooks({ pickFolder: true });
        expect(result).toEqual({
            outcome: "searched",
            newest: { id: "Good.bloompub", title: "Good.bloompub" },
            failed: [{ outcome: "failed", fileName: "Bad.bloompub", problem: "unreadableBook" }],
        });
    });

    test("a folder with no book or shelf in it leaves the books folder unread", async () => {
        fake.state.canRead = true;
        fake.folders.set(OLD_BLOOM_FOLDER_TREE, { files: [["deviceId.json", 100]], folders: [] });
        const localFiles = vi.spyOn(fake.device, "localFiles");
        expect(await finder.importArrived()).toBeUndefined();
        expect(localFiles).not.toHaveBeenCalled();
    });

    test("picking no folder adds nothing", async () => {
        fake.state.picked = undefined;
        expect(await finder.importLostBooks({ pickFolder: true })).toEqual({ outcome: "cancelled" });
        expect(fake.importFile).not.toHaveBeenCalled();
    });

    test("without the picker, it searches the Bloom folder", async () => {
        fake.state.canRead = true;
        fake.folders.set(OLD_BLOOM_FOLDER_TREE, { files: [["A.bloompub", 100]], folders: [] });
        await finder.importLostBooks({ pickFolder: false });
        expect(fake.pickFolder).not.toHaveBeenCalled();
        expect(imported()).toEqual(["A.bloompub"]);
    });

    test("without the picker or access to the Bloom folder, it fails", async () => {
        await expect(finder.importLostBooks({ pickFolder: false })).rejects.toThrow();
    });
});

describe("skipping duplicates", () => {
    beforeEach(() => {
        fake.state.canRead = true;
    });

    test("a book that the books folder has at least as new is not added", async () => {
        fake.folders.set(OLD_BLOOM_FOLDER_TREE, {
            files: [["Same.bloompub", 100], ["Older.bloompub", 100]],
            folders: [],
        });
        fake.state.local.set("Same.bloompub", 100);
        fake.state.local.set("Older.bloompub", 50);
        await finder.importLostBooks({ pickFolder: false });
        expect(imported()).toEqual(["Older.bloompub"]);
    });

    test("a second search finds nothing new, and says so", async () => {
        fake.folders.set(OLD_BLOOM_FOLDER_TREE, { files: [["A.bloompub", 100]], folders: [] });
        await finder.importLostBooks({ pickFolder: false });
        expect(await finder.importLostBooks({ pickFolder: false })).toEqual({
            outcome: "searched",
            newest: undefined,
            failed: [],
        });
        expect(imported()).toEqual(["A.bloompub"]);
    });

    test("a book that changed in the Bloom folder is added again when the app comes to the front", async () => {
        fake.state.local.set("A.bloompub", 100);
        fake.folders.set(OLD_BLOOM_FOLDER_TREE, { files: [["A.bloompub", 200]], folders: [] });
        await finder.importArrived();
        expect(imported()).toEqual(["A.bloompub"]);
    });

    test("coming to the front does nothing when the app may not read the Bloom folder", async () => {
        fake.state.canRead = false;
        fake.folders.set(OLD_BLOOM_FOLDER_TREE, { files: [["A.bloompub", 100]], folders: [] });
        expect(await finder.importArrived()).toBeUndefined();
        expect(fake.importFile).not.toHaveBeenCalled();
    });

    test("gives the newest book that arrived", async () => {
        fake.folders.set(OLD_BLOOM_FOLDER_TREE, { files: [["Old.bloompub", 100], ["New.bloompub", 200]], folders: [] });
        expect(await finder.importArrived()).toEqual({ id: "New.bloompub", title: "New.bloompub" });
    });

    test("gives each file's time to the import, which keeps a newer copy of the same book under another name", async () => {
        fake.folders.set(OLD_BLOOM_FOLDER_TREE, { files: [["Book (1).bloompub", 100]], folders: [] });
        await finder.importArrived();
        expect(fake.importFile.mock.calls).toEqual([[expect.stringContaining("Book"), 100]]);
    });

    test("a file that a newer version replaces while another is imported is imported with its new time", async () => {
        const files: [string, number][] = [["A.bloompub", 50], ["Book (1).bloompub", 100]];
        fake.folders.set(OLD_BLOOM_FOLDER_TREE, { files, folders: [] });
        fake.importFile.mockImplementationOnce(async () => {
            files[1][1] = 300;
            return { outcome: "added", item: { id: "A.bloompub", title: "A" } as Book };
        });
        await finder.importArrived();
        expect(fake.importFile.mock.calls[1]).toEqual([expect.stringContaining("Book"), 300]);
    });

    test("a release build leaves a file that a newer version replaced while it was imported", async () => {
        fake.state.releaseBuild = true;
        const files: [string, number][] = [["A.bloompub", 50], ["Book.bloompub", 100]];
        fake.folders.set(OLD_BLOOM_FOLDER_TREE, { files, folders: [] });
        fake.importFile.mockImplementationOnce(async () => {
            files[0][1] = 300;
            return { outcome: "added", item: { id: "A.bloompub", title: "A" } as Book };
        });
        await finder.importArrived();
        expect(fake.deleteFile.mock.calls).toEqual([[expect.stringContaining("Book.bloompub")]]);
    });

    test("does not give a file whose newer copy the books folder kept, so it is not announced each time", async () => {
        fake.folders.set(OLD_BLOOM_FOLDER_TREE, { files: [["Book (1).bloompub", 100]], folders: [] });
        fake.importFile.mockResolvedValueOnce({
            outcome: "added",
            item: { id: "Book.bloompub", title: "Book" } as Book,
            keptNewer: true,
        });
        expect(await finder.importArrived()).toBeUndefined();
    });

    test("searches that overlap run one after the other, so a book is added once", async () => {
        fake.folders.set(OLD_BLOOM_FOLDER_TREE, { files: [["A.bloompub", 100]], folders: [] });
        await Promise.all([finder.importArrived(), finder.importLostBooks({ pickFolder: false })]);
        expect(imported()).toEqual(["A.bloompub"]);
    });
});

describe("books that arrive over USB", () => {
    beforeEach(() => {
        fake.state.canRead = true;
        fake.state.marker = 500;
        fake.folders.set(OLD_BLOOM_FOLDER_TREE, { files: [], folders: [] });
    });
    const usbBookArrives = (name: string, at: number) => {
        fake.folders.get(OLD_BLOOM_FOLDER_TREE)!.files.push([name, at]);
        fake.state.marker = at;
    };

    test("are added and given only when the marker changed since the app last looked, and otherwise the folder is not listed", async () => {
        await finder.importArrived();
        const list = vi.spyOn(fake.device, "list");
        expect(await finder.importIfUsbArrived()).toBeUndefined();
        expect(list).not.toHaveBeenCalled();

        usbBookArrives("A.bloompub", 600);
        expect(await finder.importIfUsbArrived()).toEqual({ id: "A.bloompub", title: "A.bloompub" });
        expect(await finder.importIfUsbArrived()).toBeUndefined();
        expect(imported()).toEqual(["A.bloompub"]);
        expect(list).toHaveBeenCalledOnce();
    });

    test("a marker that appears for the first time counts as a change, as in the existing Bloom Reader", async () => {
        fake.state.marker = 0;
        await finder.importArrived();
        usbBookArrives("A.bloompub", 600);
        expect(await finder.importIfUsbArrived()).toBeDefined();
    });

    test("a book that arrived before the first check is added by it", async () => {
        usbBookArrives("A.bloompub", 600);
        expect(await finder.importIfUsbArrived()).toBeDefined();
    });

    test("nothing is read when the app may not read the Bloom folder", async () => {
        fake.state.canRead = false;
        const list = vi.spyOn(fake.device, "list");
        expect(await finder.importIfUsbArrived()).toBeUndefined();
        expect(list).not.toHaveBeenCalled();
    });

    test.each([
        ["the user chooses the folder in the picker", async () => void (await finder.importLostBooks({ pickFolder: true }))],
        [
            "the app comes to the front after the user has granted access",
            async () => {
                fake.state.canRead = true;
                await finder.importArrived();
            },
        ],
        [
            "a search finds that the user has granted access",
            async () => {
                fake.state.canRead = true;
                await finder.importLostBooks({ pickFolder: false });
            },
        ],
    ])("without access, the checks do not even ask for the folder, until %s", async (_, grant) => {
        fake.state.canRead = false;
        fake.state.picked = OLD_BLOOM_FOLDER_TREE;
        const readableUri = vi.spyOn(fake.device.bloomFolder, "readableUri");
        await finder.importArrived();
        await finder.importIfUsbArrived();
        await finder.importIfUsbArrived();
        expect(readableUri).toHaveBeenCalledOnce();

        await grant();
        usbBookArrives("A.bloompub", 600);
        expect(await finder.importIfUsbArrived()).toEqual({ id: "A.bloompub", title: "A.bloompub" });
    });
});

describe("deleting what was added from the Bloom folder", () => {
    beforeEach(() => {
        fake.state.canRead = true;
        fake.folders.set(OLD_BLOOM_FOLDER_TREE, {
            files: [["A.bloompub", 100], ["Bad.bloompub", 100], ["Kept.bloompub", 100]],
            folders: [`${OLD_BLOOM_FOLDER_TREE}/sub`],
        });
        fake.folders.set(`${OLD_BLOOM_FOLDER_TREE}/sub`, { files: [["Shelf.bloomshelf", 100]], folders: [] });
        fake.state.unreadable.add("Bad.bloompub");
        // The books folder has this one as new already.
        fake.state.local.set("Kept.bloompub", 100);
    });

    test.each([
        ["coming to the front", () => finder.importArrived()],
        ["Find lost books", () => finder.importLostBooks({ pickFolder: false })],
    ])("a release build deletes each book and shelf that %s adds, and leaves the rest", async (_, search) => {
        fake.state.releaseBuild = true;
        await search();
        expect(fake.deleteFile.mock.calls.map(([uri]) => uri)).toEqual([
            `${OLD_BLOOM_FOLDER_TREE}/A.bloompub`,
            `${OLD_BLOOM_FOLDER_TREE}/sub/Shelf.bloomshelf`,
        ]);
    });

    test("with the storage permission, it reads the Bloom folder directly, and a release build deletes what it adds from there", async () => {
        fake.state.canRead = false;
        fake.state.storagePermission = true;
        fake.state.releaseBuild = true;
        fake.folders.set(BLOOM_FILES, { files: [["A.bloompub", 100]], folders: [] });
        expect(await finder.importArrived()).toEqual({ id: "A.bloompub", title: "A.bloompub" });
        expect(fake.deleteFile.mock.calls.map(([uri]) => uri)).toEqual([`${BLOOM_FILES}/A.bloompub`]);
    });

    test("a release build deletes nothing from a folder that the user picks other than the Bloom folder", async () => {
        fake.state.releaseBuild = true;
        fake.folders.set(PICKED, { files: [["A.bloompub", 100]], folders: [] });
        await finder.importLostBooks({ pickFolder: true });
        expect(imported()).toEqual(["A.bloompub"]);
        expect(fake.deleteFile).not.toHaveBeenCalled();
    });

    test("another build leaves the files, so a book that the user deleted is added again, as in the existing Bloom Reader's alpha and beta", async () => {
        expect(await finder.importArrived()).toBeDefined();
        expect(fake.deleteFile).not.toHaveBeenCalled();
        fake.state.local.delete("A.bloompub");
        await finder.importArrived();
        expect(imported().filter((name) => name === "A.bloompub")).toHaveLength(2);
    });
});

describe("the Bloom folder", () => {
    test("getOldBloomFolder says whether the folder exists, whether the app may read it, through the folder picker or the storage permission, and whether the user chose it in the picker", async () => {
        expect(await finder.getOldBloomFolder()).toEqual({ exists: true, hasAccess: false, chosenInPicker: false });
        fake.state.picked = OLD_BLOOM_FOLDER_TREE;
        fake.folders.set(OLD_BLOOM_FOLDER_TREE, { files: [], folders: [] });
        await finder.importLostBooks({ pickFolder: true });
        expect(await finder.getOldBloomFolder()).toEqual({ exists: true, hasAccess: true, chosenInPicker: true });
        fake.state.canRead = false;
        fake.state.storagePermission = true;
        expect(await finder.getOldBloomFolder()).toEqual({ exists: true, hasAccess: true, chosenInPicker: false });
    });

    test("without access, a search of the Bloom folder is refused and nothing arrives from it", async () => {
        await expect(finder.importLostBooks({ pickFolder: false })).rejects.toThrow("may not read");
        expect(await finder.importArrived()).toBeUndefined();
    });
});
