import { unpackBundle } from "@shared/books/bundle";
import { describe, expect, test, vi } from "vite-plus/test";

// The sharing's own device uses these. The tests give it a fake device instead.
vi.mock("expo", () => ({ requireOptionalNativeModule: () => null }));
vi.mock("expo-file-system", () => ({ File: class {}, FileMode: {} }));
vi.mock("expo-sharing", () => ({}));
vi.mock("react-native", () => ({ Share: {} }));
vi.mock("../constants/Locations", () => ({
    Locations: { ShareFolder: "file:///cache/tempForSharing" },
}));
vi.mock("../util/FileUtil", () => ({ ensureFolder: () => {}, safeUnlink: () => {} }));
vi.mock("./openFiles", () => ({
    fileIn: (folder: string, name: string) => `${folder}/${encodeURIComponent(name)}`,
}));

import { createSharing, ShareDevice } from "./sharing";

const bytes = (text: string) => new TextEncoder().encode(text);

/** A device whose files are in memory. */
function fakeDevice(files: Record<string, string>) {
    const stored = new Map(Object.entries(files).map(([path, text]) => [path, bytes(text)]));
    const shared: { path: string; mimeType: string; dialogTitle: string }[] = [];
    // What each shared file held when the share sheet was shown.
    const sharedContent: Uint8Array[] = [];
    const d: ShareDevice = {
        shareFile: async (path, options) => {
            shared.push({ path, ...options });
            sharedContent.push(stored.get(path)!);
        },
        shareText: vi.fn(async () => {}),
        apkUrl: () => "file:///data/app/base.apk",
        deviceName: () => "Pixel 7",
        ensureFolder: () => {},
        copy: async (from, to) => {
            const content = stored.get(from);
            if (!content) throw new Error("no such file");
            stored.set(to, content);
        },
        size: (path) => stored.get(path)!.length,
        open: (path) => {
            const content = stored.get(path)!;
            let offset = 0;
            return {
                read: async (length) => {
                    const chunk = content.subarray(offset, offset + length);
                    offset += chunk.length;
                    return chunk;
                },
                close: () => {},
            };
        },
        createFile: (path) => {
            stored.set(path, new Uint8Array());
            return {
                write: async (chunk) => {
                    const old = stored.get(path)!;
                    const joined = new Uint8Array(old.length + chunk.length);
                    joined.set(old);
                    joined.set(chunk, old.length);
                    stored.set(path, joined);
                },
                close: () => {},
            };
        },
        remove: (path) => {
            stored.delete(path);
        },
    };
    return { d, stored, shared, sharedContent };
}

/** The names of the files in a bundle, in order. */
async function namesIn(bundle: Uint8Array): Promise<string[]> {
    let offset = 0;
    return unpackBundle(
        async (length) => {
            const chunk = bundle.subarray(offset, offset + length);
            offset += chunk.length;
            return chunk;
        },
        () => ({ write: async () => {}, close: () => {} })
    );
}

const BUNDLE = "file:///cache/tempForSharing/Pixel%207.bloombundle";

describe("sharing", () => {
    test("shares a book's own file as application/zip", () => {
        const { d, shared } = fakeDevice({ "file:///books/Moon.bloompub": "moon" });
        createSharing(d).shareBook("file:///books/Moon.bloompub", "Share Moon");
        expect(shared).toEqual([
            { path: "file:///books/Moon.bloompub", mimeType: "application/zip", dialogTitle: "Share Moon" },
        ]);
    });

    test("bundles the books and shelves under the device's name, with each file's decoded name, and shares it", async () => {
        const { d, shared, sharedContent } = fakeDevice({
            "file:///books/The%20Moon.bloompub": "moon",
            "file:///books/animals.bloomshelf": "{}",
        });
        const result = await createSharing(d).shareBundle(
            ["file:///books/The%20Moon.bloompub", "file:///books/animals.bloomshelf"],
            "Share Books via"
        );
        expect(result).toEqual({ cancelled: false });
        expect(shared).toEqual([
            { path: BUNDLE, mimeType: "application/zip", dialogTitle: "Share Books via" },
        ]);
        expect(await namesIn(sharedContent[0])).toEqual(["The Moon.bloomd", "animals.bloomshelf"]);
    });

    test("deletes the bundle and shares nothing when the user cancels while it is written", async () => {
        const { d, stored, shared } = fakeDevice({ "file:///books/A.bloompub": "a" });
        const sharing = createSharing(d);
        const write = d.createFile;
        // Cancel arrives after the first block has been written.
        d.createFile = (path) => {
            const sink = write(path);
            return {
                ...sink,
                write: async (chunk) => {
                    await sink.write(chunk);
                    sharing.cancelBundle();
                },
            };
        };
        const result = await sharing.shareBundle(["file:///books/A.bloompub"], "Share Books via");
        expect(result).toEqual({ cancelled: true });
        expect(shared).toEqual([]);
        expect(stored.has(BUNDLE)).toBe(false);
    });

    test("deletes the bundle, shares nothing and rejects when a file cannot be read", async () => {
        const { d, stored, shared } = fakeDevice({ "file:///books/A.bloompub": "a" });
        d.open = () => {
            throw new Error("unreadable");
        };
        await expect(
            createSharing(d).shareBundle(["file:///books/A.bloompub"], "Share Books via")
        ).rejects.toThrow("unreadable");
        expect(shared).toEqual([]);
        expect(stored.has(BUNDLE)).toBe(false);
    });

    test("a Cancel with no bundle being written does not stop the next one", async () => {
        const { d, shared } = fakeDevice({ "file:///books/A.bloompub": "a" });
        const sharing = createSharing(d);
        sharing.cancelBundle();
        await expect(sharing.shareBundle(["file:///books/A.bloompub"], "t")).resolves.toEqual({
            cancelled: false,
        });
        expect(shared).toHaveLength(1);
    });

    test("copies the installed APK to BloomReader.apk and shares it as an Android package", async () => {
        const { d, shared, sharedContent } = fakeDevice({ "file:///data/app/base.apk": "apk" });
        await createSharing(d).shareApp("Share App via");
        expect(shared).toEqual([
            {
                path: "file:///cache/tempForSharing/BloomReader.apk",
                mimeType: "application/vnd.android.package-archive",
                dialogTitle: "Share App via",
            },
        ]);
        expect(new TextDecoder().decode(sharedContent[0])).toBe("apk");
    });

    test("rejects, sharing nothing, when the APK cannot be copied", async () => {
        const { d, shared } = fakeDevice({});
        await expect(createSharing(d).shareApp("Share App via")).rejects.toThrow();
        expect(shared).toEqual([]);
    });

    test("does not wait for the user to leave the share sheet", async () => {
        const { d } = fakeDevice({ "file:///data/app/base.apk": "apk" });
        d.shareFile = () => new Promise(() => {});
        await expect(createSharing(d).shareApp("Share App via")).resolves.toBeUndefined();
    });
});
