import type { Imported } from "bloom-reader-shared/backend/openFiles";
import { serialQueue } from "bloom-reader-shared/util/serialQueue";
import { booksAndShelves, booksToImport, FoundFile } from "bloom-reader-shared/books/lostBooks";
import type { FileImport, LostBooks } from "bloom-reader-shared/bridge/contract";
import type { BookOrShelf } from "bloom-reader-shared/models/BookOrShelf";
import { decodeIfEncoded } from "bloom-reader-shared/util/FileUtil";
import { Directory, File } from "expo-file-system";
import { Locations } from "../constants/Locations";
import { publishedChannel } from "../util/appIdentity";
import { errorWithStack, logError } from "../util/ErrorLog";
import { fileDisplayName } from "../util/fileDisplayName";
import { asOneChange } from "./addToCollection";
import { filesInTree } from "./filesInTree";
import { BloomFolder, fileInBloomFolder, OLD_BLOOM_FOLDER_DOCUMENT } from "./bloomFolder";
import { listFolder, pickFolder } from "./safFolders";

/** What the search for lost books needs from the device. Tests give it a fake. */
export type LostBooksDevice = {
    /** The `Bloom` folder at the root of the phone's shared storage. */
    bloomFolder: Pick<
        BloomFolder,
        "exists" | "readableUri" | "canRead" | "isBloomFolder" | "chosenInPicker" | "requestPermission"
    >;
    /** Shows the system's folder picker at a folder, and gives the URI of the folder picked, or undefined for none. */
    pickFolder: (initialUri: string) => Promise<string | undefined>;
    /** The URIs of the folders in a folder, and its files. */
    list: (folderUri: string) => { folders: string[]; files: FoundFile[] };
    /** The files in the books folder: each name, with when it last changed. */
    localFiles: () => Map<string, number>;
    /**
     * Adds a book or shelf file to the collection, unless the books folder has a copy that is newer than `foundAt`, when
     * the file last changed (0 when the device cannot tell).
     */
    importFile: (uri: string, foundAt: number) => Promise<Imported>;
    /** When a file last changed, in milliseconds since 1970, or 0 when the device cannot tell. */
    modifiedOf: (uri: string) => number;
    /** Runs a task that imports many files, so that they reach the stored collection and the book list as one change. */
    asOneChange: <T>(task: () => Promise<T>) => Promise<T>;
    /**
     * Whether the books that the app adds from the `Bloom` folder are then deleted from there: in release builds, as
     * the existing Bloom Reader's production builds delete them, and not in its debug, alpha and beta builds. A preview
     * build, of any channel, leaves them, so that the existing Bloom Reader on the same phone still finds them.
     */
    deletesFromBloomFolder: () => boolean;
    /** Deletes a file that a search found. A file that cannot be deleted is logged and left. */
    deleteFile: (uri: string) => void;
    /**
     * When USB_MARKER in the `Bloom` folder last changed, in milliseconds since 1970, or 0 when it is not there or the
     * device cannot tell. `folderUri` is the folder's URI as `readableUri` gives it.
     */
    markerModified: (folderUri: string) => number;
};

/** How often the book list looks for books that arrived over USB, as in the existing Bloom Reader. */
export const USB_POLL_MS = 1000;

/**
 * The file in the `Bloom` folder that Bloom Editor writes again each time it copies a book there over USB, so that the
 * app need look only at when it changed, as the existing Bloom Reader does (BloomReaderApplication.SOMETHING_MODIFIED_FILE_NAME).
 */
export const USB_MARKER = "something.modified";

function modifiedOf(uri: string): number {
    // Only the time: on a tree from the folder picker, each property of the file is a query of its own.
    try {
        return new File(uri).modificationTime ?? 0;
    } catch {
        return 0;
    }
}

export const lostBooksDevice = (
    bloomFolder: BloomFolder,
    importFile: LostBooksDevice["importFile"]
): LostBooksDevice => ({
    bloomFolder,
    pickFolder,
    list: (folderUri) => {
        const { folders, files } = listFolder(folderUri);
        return {
            folders,
            files: files.map((file) => ({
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
    modifiedOf,
    asOneChange,
    deletesFromBloomFolder: () => publishedChannel() === "release",
    deleteFile: (uri) => {
        try {
            new File(uri).delete();
        } catch (e) {
            logError(`[lostBooks] Could not delete ${uri}: ${errorWithStack(e)}`);
        }
    },
    markerModified: (folderUri) => modifiedOf(fileInBloomFolder(folderUri, USB_MARKER)),
});

/**
 * Finds the books that the existing Bloom Reader left in its `Bloom` folder, or that Bloom Editor copied there over USB,
 * and the books in a folder that the user picks, and adds them to the collection. In a release build, as in the existing
 * Bloom Reader's, each book or shelf that it adds from the `Bloom` folder is then deleted from there; it deletes nothing
 * from another folder. The app reads the `Bloom` folder directly while it holds the storage permission, and otherwise
 * only after the user chooses it in the folder picker, as the Storage Access Framework requires (see bloomFolder.ts).
 * Searches run one at a time.
 */
export function createLostBooksFinder(d: LostBooksDevice) {
    const oneAtATime = serialQueue();
    // When USB_MARKER had last changed as the app last looked in the `Bloom` folder for books that arrived.
    let markerSeen: number | undefined;

    // Whether the app was not allowed to read the `Bloom` folder when it last asked. It asks each time that it comes to
    // the front, which it also does after the user answers Android's folder picker or permission request.
    let refused = false;

    async function readableBloomFolder(): Promise<string | undefined> {
        const bloomUri = await d.bloomFolder.readableUri();
        refused = !bloomUri;
        return bloomUri;
    }

    // Adds the books in the `Bloom` folder that the books folder lacks or has older (see importArrived), and gives the
    // newest that it added, if any. `marker` is when USB_MARKER last changed, read before the folder is listed, so
    // that a book that arrives while it is listed is found at the next check.
    async function importArrivedFrom(bloomUri: string, marker: number): Promise<BookOrShelf | undefined> {
        markerSeen = marker;
        const { newest } = await importFrom(bloomUri);
        return newest;
    }

    /**
     * Adds a file that a search found, as it is now, and says, when it was added, whether it is still that file. Bloom Editor may copy a
     * newer version over it while it is imported. That version is then added at once, because a later search would take
     * the copy just added, whose time is later, for the newer one. A version that cannot be read is still arriving, and
     * a later search adds it once its time is later than that of the copy.
     */
    async function importAsItIs(uri: string): Promise<{ result: Imported; unchanged: boolean }> {
        let foundAt = d.modifiedOf(uri);
        let result = await d.importFile(uri, foundAt);
        let now = d.modifiedOf(uri);
        while (result.outcome === "added" && now !== foundAt) {
            // Without a time, the file takes the place of the copy just added.
            const newer = await d.importFile(uri, result.keptNewer ? now : 0);
            if (newer.outcome !== "added") return { result, unchanged: false };
            result = newer;
            foundAt = now;
            now = d.modifiedOf(uri);
        }
        return { result, unchanged: true };
    }

    // Adds the books and shelves in the folder that the books folder lacks or has older, and in a release build deletes
    // each that it added from the `Bloom` folder.
    async function importFrom(folderUri: string): Promise<Extract<LostBooks, { outcome: "searched" }>> {
        const deleteAdded = d.bloomFolder.isBloomFolder(folderUri) && d.deletesFromBloomFolder();
        let newest: BookOrShelf | undefined;
        const failed: Extract<FileImport, { outcome: "failed" }>[] = [];
        // The books folder is listed only when there is something that it might lack, which is seldom, since the app
        // looks here each time that it comes back to the front.
        const found = booksAndShelves(filesInTree(d.list, folderUri, "lostBooks"));
        const toImport = found.length ? booksToImport(found, d.localFiles()) : [];
        // Oldest first, so the last added is the newest.
        const importAll = async () => {
            for (const file of toImport) {
                const { result, unchanged } = await importAsItIs(file.uri);
                if (result.outcome === "added") {
                    // A file whose newer copy the books folder already has is not new, so the list does not announce it
                    // each time that the app looks in a folder that keeps its files.
                    if (!result.keptNewer) newest = result.item;
                    if (deleteAdded && unchanged) d.deleteFile(file.uri);
                } else if (result.outcome === "failed") failed.push(result);
            }
        };
        if (toImport.length) await d.asOneChange(importAll);
        return { outcome: "searched", newest, failed };
    }

    /**
     * As importArrived, but only when USB_MARKER has changed since the app last looked, as Bloom Editor changes it each
     * time it copies a book into the folder over USB. Otherwise it lists nothing: it asks only whether the app may read
     * the folder and when the marker changed, so it can run every second. While the app may not read the folder, it asks
     * nothing, because each question is a query that Android refuses and logs.
     */
    const importIfUsbArrived = (): Promise<BookOrShelf | undefined> =>
        oneAtATime(async () => {
            if (refused) return undefined;
            const bloomUri = await readableBloomFolder();
            if (!bloomUri) return undefined;
            const marker = d.markerModified(bloomUri);
            return marker === markerSeen ? undefined : importArrivedFrom(bloomUri, marker);
        });

    return {
        getOldBloomFolder: async () => ({
            exists: d.bloomFolder.exists(),
            hasAccess: await d.bloomFolder.canRead(),
            chosenInPicker: d.bloomFolder.chosenInPicker(),
        }),

        /**
         * Searches the folder that the user picks, or the `Bloom` folder, for books and shelves to add (see the
         * contract's `importLostBooks`).
         */
        importLostBooks: ({ pickFolder }: { pickFolder: boolean }): Promise<LostBooks> =>
            oneAtATime(async () => {
                if (pickFolder) {
                    const folder = await d.pickFolder(OLD_BLOOM_FOLDER_DOCUMENT);
                    if (!folder) return { outcome: "cancelled" };
                    if (d.bloomFolder.isBloomFolder(folder)) refused = false;
                    return importFrom(folder);
                }
                let bloomUri = await readableBloomFolder();
                if (!bloomUri && (await d.bloomFolder.requestPermission())) bloomUri = await readableBloomFolder();
                return bloomUri ? importFrom(bloomUri) : { outcome: "needsFolder" };
            }),

        /**
         * Adds the books in the `Bloom` folder that the books folder lacks or has older, as the existing Bloom Reader
         * moves them in when it starts and when it comes back to the front, and gives the newest that it added, if
         * any. It does nothing when the app may not read the folder. In a build that keeps the folder's files, as in
         * the existing Bloom Reader's alpha and beta builds, a book that the user deleted is added again.
         */
        importArrived: (): Promise<BookOrShelf | undefined> =>
            oneAtATime(async () => {
                const bloomUri = await readableBloomFolder();
                if (!bloomUri) return undefined;
                return importArrivedFrom(bloomUri, d.markerModified(bloomUri));
            }),

        /**
         * Looks every second, from `start` to `stop` and while `listShown` says that the book list shows, for books that
         * Bloom Editor copies to the phone over USB, as the existing Bloom Reader's book list does while its screen is in
         * front (BaseActivity.createFileObserver). It adds them, and gives `added` the newest. A check never starts while
         * the one before is still running.
         */
        watchUsb(listShown: () => boolean, added: (newest: BookOrShelf) => void) {
            let timer: ReturnType<typeof setInterval> | undefined;
            let busy = false;
            async function check() {
                if (busy || !listShown()) return;
                busy = true;
                try {
                    const newest = await importIfUsbArrived();
                    if (newest) added(newest);
                } catch (e) {
                    console.warn("Could not check for books that arrived over USB.", e);
                } finally {
                    busy = false;
                }
            }
            const stop = () => clearInterval(timer);
            return {
                start() {
                    stop();
                    timer = setInterval(check, USB_POLL_MS);
                },
                stop,
            };
        },
    };
}

export type LostBooksFinder = ReturnType<typeof createLostBooksFinder>;
