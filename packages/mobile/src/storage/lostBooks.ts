import { serialQueue } from "@shared/util/serialQueue";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
    booksAndShelves,
    booksToImport,
    FoundFile,
    foundKey,
} from "@shared/books/lostBooks";
import type { FileImport, LostBooks } from "@shared/bridge/contract";
import { describeError } from "@shared/bridge/envelope";
import type { BookOrShelf } from "@shared/models/BookOrShelf";
import { decodeIfEncoded } from "@shared/util/FileUtil";
import { requireOptionalNativeModule } from "expo";
import { Directory, File } from "expo-file-system";
import { Locations } from "../constants/Locations";
import { errorWithStack, logError } from "../util/ErrorLog";
import { fileDisplayName } from "../util/fileDisplayName";

/**
 * The folder "Bloom" at the root of the phone's shared storage, which the existing Bloom Reader used for its books and
 * which Bloom Editor copies books into over USB, as Android's Storage Access Framework names it: the tree that the
 * folder picker grants, and the document that the picker opens at, as the existing Bloom Reader's SAFUtilities names
 * them.
 */
export const OLD_BLOOM_FOLDER_TREE =
    "content://com.android.externalstorage.documents/tree/primary%3ABloom";
export const OLD_BLOOM_FOLDER_DOCUMENT =
    "content://com.android.externalstorage.documents/document/primary%3ABloom";

/** What the search for lost books needs from the device. Tests give it a fake. */
export type LostBooksDevice = {
    /** Whether the folder `Bloom` exists at the root of the phone's shared storage. */
    oldBloomFolderExists: () => boolean;
    /** Whether the app may read the `Bloom` folder, because the user chose it in the folder picker. */
    canReadOldBloomFolder: () => boolean;
    /** Shows the system's folder picker at a folder, and gives the URI of the folder picked, or undefined for none. */
    pickFolder: (initialUri: string) => Promise<string | undefined>;
    /** The URIs of the folders in a folder, and its files. */
    list: (folderUri: string) => { folders: string[]; files: FoundFile[] };
    /** The files in the books folder: each name, with when it last changed. */
    localFiles: () => Map<string, number>;
    /** Adds a book or shelf file to the collection, as a file that the user picked is added. */
    importFile: (uri: string) => Promise<FileImport>;
    getItem: (key: string) => Promise<string | null>;
    setItem: (key: string, value: string) => Promise<void>;
};

/** Set once the app has started for the first time. */
const STARTED_KEY = "lostBooks.started";
/** The keys (see foundKey) of the book and shelf files that searches found, as a JSON array. */
const FOUND_KEY = "lostBooks.found";

// modules/old-bloom-folder, which only Android has.
const native = requireOptionalNativeModule<{ exists(): boolean }>("OldBloomFolder");

function isPickerCancelled(error: unknown): boolean {
    return (
        (error as { code?: unknown })?.code === "ERR_PICKER_CANCELLED" ||
        /cancel/i.test(describeError(error))
    );
}

export const lostBooksDevice = (importFile: (uri: string) => Promise<FileImport>): LostBooksDevice => ({
    oldBloomFolderExists: () => native?.exists() ?? false,
    // Without the user's permission, Android answers that the folder is not there.
    canReadOldBloomFolder: () => {
        try {
            return new Directory(OLD_BLOOM_FOLDER_TREE).exists;
        } catch {
            return false;
        }
    },
    pickFolder: async (initialUri) => {
        try {
            return (await Directory.pickDirectoryAsync(initialUri)).uri;
        } catch (e) {
            if (isPickerCancelled(e)) return undefined;
            throw e;
        }
    },
    list: (folderUri) => {
        const entries = new Directory(folderUri).list();
        return {
            folders: entries.filter((e) => e instanceof Directory).map((e) => e.uri),
            files: entries
                .filter((e): e is File => e instanceof File)
                .map((file) => ({
                    uri: file.uri,
                    name: fileDisplayName(file.uri),
                    modified: file.modificationTime ?? 0,
                })),
        };
    },
    localFiles: () => {
        const folder = new Directory(Locations.BooksFolder);
        const files = new Map<string, number>();
        if (!folder.exists) return files;
        for (const entry of folder.list()) {
            if (entry instanceof File) files.set(decodeIfEncoded(entry.name), entry.modificationTime ?? 0);
        }
        return files;
    },
    importFile,
    getItem: (key) => AsyncStorage.getItem(key),
    setItem: (key, value) => AsyncStorage.setItem(key, value),
});

/**
 * Finds the books that the existing Bloom Reader left in its `Bloom` folder, or that Bloom Editor copied there over USB,
 * and the books in a folder that the user picks, and adds them to the collection without deleting the files. The app
 * reads the `Bloom` folder only after the user chooses it in the folder picker, as the Storage Access Framework
 * requires. Searches run one at a time.
 */
export function createLostBooksFinder(d: LostBooksDevice) {
    const oneAtATime = serialQueue();
    // The newest book that importArrived added and that the book list has not taken yet.
    let arrived: BookOrShelf | undefined;

    // The files in the folder and all the folders in it. A folder that cannot be read is logged and skipped.
    function filesIn(folderUri: string): FoundFile[] {
        let listing: ReturnType<LostBooksDevice["list"]>;
        try {
            listing = d.list(folderUri);
        } catch (e) {
            logError(`[lostBooks] Could not read ${folderUri}: ${errorWithStack(e)}`);
            return [];
        }
        return [...listing.files, ...listing.folders.flatMap(filesIn)];
    }

    // Adds the books and shelves in the folder that the books folder lacks or has older. With `skipFoundBefore`, it
    // also leaves out every file that an earlier search found, whether or not that search added it.
    async function importFrom(
        folderUri: string,
        { skipFoundBefore }: { skipFoundBefore: boolean }
    ): Promise<Extract<LostBooks, { outcome: "searched" }>> {
        const stored = await d.getItem(FOUND_KEY);
        const foundBefore = new Set<string>(stored ? JSON.parse(stored) : []);
        const found = booksAndShelves(filesIn(folderUri));
        const anyNew = found.some((file) => !foundBefore.has(foundKey(file)));
        // When every file was found before, the books folder need not be listed.
        const toImport =
            skipFoundBefore && !anyNew
                ? []
                : booksToImport(found, d.localFiles(), skipFoundBefore ? foundBefore : undefined);
        let newest: BookOrShelf | undefined;
        const failed: Extract<FileImport, { outcome: "failed" }>[] = [];
        // Oldest first, so the last added is the newest.
        for (const file of toImport) {
            const result = await d.importFile(file.uri);
            if (result.outcome === "added") newest = result.item;
            else if (result.outcome === "failed") failed.push(result);
        }
        // A file skipped because the books folder already had it is remembered too, so that if the user deletes that
        // book, coming to the front does not add it again.
        if (anyNew) {
            found.forEach((file) => foundBefore.add(foundKey(file)));
            await d.setItem(FOUND_KEY, JSON.stringify([...foundBefore]));
        }
        return { outcome: "searched", newest, failed };
    }

    return {
        getOldBloomFolder: async () => ({
            exists: d.oldBloomFolderExists(),
            hasAccess: d.canReadOldBloomFolder(),
        }),

        /**
         * Whether to offer the `Bloom` folder's books as the app starts: only on its first run, when that folder exists
         * and the app may not read it yet.
         */
        async takeFirstRunOffer(): Promise<{ offer: boolean }> {
            if ((await d.getItem(STARTED_KEY)) !== null) return { offer: false };
            await d.setItem(STARTED_KEY, "true");
            return { offer: d.oldBloomFolderExists() && !d.canReadOldBloomFolder() };
        },

        /**
         * Searches the folder that the user picks, or the `Bloom` folder, for books and shelves to add (see the
         * contract's `importLostBooks`). It adds again a book that it added before and that the user deleted since.
         */
        importLostBooks: ({ pickFolder }: { pickFolder: boolean }): Promise<LostBooks> =>
            oneAtATime(async () => {
                if (!pickFolder && !d.canReadOldBloomFolder())
                    throw new Error("The app may not read the Bloom folder.");
                const folder = pickFolder ? await d.pickFolder(OLD_BLOOM_FOLDER_DOCUMENT) : OLD_BLOOM_FOLDER_TREE;
                return folder ? importFrom(folder, { skipFoundBefore: false }) : { outcome: "cancelled" };
            }),

        /**
         * Adds the books that arrived in the `Bloom` folder since the last search, as the existing Bloom Reader moves
         * them in when it starts and when it comes back to the front, and says whether it added any; takeArrivedBook
         * then gives the newest. It does nothing when the app may not read the folder, and adds no book that an earlier
         * search found, so that a book that the user deleted stays deleted.
         */
        importArrived: (): Promise<boolean> =>
            oneAtATime(async () => {
                if (!d.canReadOldBloomFolder()) return false;
                const { newest } = await importFrom(OLD_BLOOM_FOLDER_TREE, { skipFoundBefore: true });
                if (newest) arrived = newest;
                return newest !== undefined;
            }),

        /** The newest book that importArrived added, once (see the contract's `takeArrivedBook`). */
        takeArrivedBook: async (): Promise<FileImport> => {
            const item = arrived;
            arrived = undefined;
            return item ? { outcome: "added", item } : { outcome: "none" };
        },
    };
}

export type LostBooksFinder = ReturnType<typeof createLostBooksFinder>;
