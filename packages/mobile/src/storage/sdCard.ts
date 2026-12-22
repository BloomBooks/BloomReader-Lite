import { decodeIfEncoded } from "@shared/util/FileUtil";
import { Directory } from "expo-file-system";
import { Locations } from "../constants/Locations";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import { errorWithStack, logError } from "../util/ErrorLog";
import { isBookFile, isShelfFile } from "../util/FileUtil";
import { pickFolder } from "./lostBooks";

/**
 * The folder "BloomExternal" at the root of an SD card, as Android's Storage Access Framework names it: the tree that
 * the folder picker grants, and the document that the picker opens at, as the existing Bloom Reader's SAFUtilities
 * names them.
 */
export const bloomExternalTree = (volume: string) =>
    `content://com.android.externalstorage.documents/tree/${encodeURIComponent(volume)}%3ABloomExternal`;
export const bloomExternalDocument = (volume: string) =>
    `content://com.android.externalstorage.documents/document/${encodeURIComponent(volume)}%3ABloomExternal`;

/** What the books on an SD card need from the device. Tests give it a fake. */
export type SdCardDevice = {
    /**
     * The file:// URL of the folder "Books" in the app's own folder on the card, when it exists; otherwise the card's
     * volume id when it has a folder "BloomExternal" at its root (see `sdCardBooks` in modules/bloom-reader-android).
     */
    sdCardBooks: () => { privateBooksFolder: string | null; bloomExternalVolume: string | null };
    /** Whether the app may read a folder that the folder picker grants. Without permission, Android says it is not there. */
    canRead: (treeUri: string) => boolean;
    /** The URIs of the folders in a folder, and of its files. */
    list: (folderUri: string) => { folders: string[]; files: string[] };
    /** Shows the system's folder picker at a folder, and gives the URI of the folder picked, or undefined for none. */
    pickFolder: (initialUri: string) => Promise<string | undefined>;
};

export const sdCardDevice: SdCardDevice = {
    sdCardBooks: () => bloomReaderAndroid?.sdCardBooks() ?? { privateBooksFolder: null, bloomExternalVolume: null },
    canRead: (treeUri) => {
        try {
            return new Directory(treeUri).exists;
        } catch {
            return false;
        }
    },
    list: (folderUri) => {
        const entries = new Directory(folderUri).list();
        return {
            folders: entries.filter((e) => e instanceof Directory).map((e) => e.uri),
            files: entries.filter((e) => !(e instanceof Directory)).map((e) => e.uri),
        };
    },
    pickFolder,
};

/**
 * The books and shelves on a removable SD card, which the app reads where they lie, without copying them, as the
 * existing Bloom Reader does: those in the app's own folder on the card when it has one, which needs no permission, or
 * else those in the card's "BloomExternal" folder, once the user has chosen that folder in the folder picker. Until
 * then the book list offers "Show Books on SD Card".
 */
export function createSdCardBooks(d: SdCardDevice) {
    // The folder to read, if the app may read one.
    function folder(): string | undefined {
        const { privateBooksFolder, bloomExternalVolume } = d.sdCardBooks();
        if (privateBooksFolder) return privateBooksFolder;
        if (!bloomExternalVolume) return undefined;
        const tree = bloomExternalTree(bloomExternalVolume);
        return d.canRead(tree) ? tree : undefined;
    }

    // The files in the folder and all the folders in it, as the existing Bloom Reader searches them. A folder that
    // cannot be read is logged and skipped.
    function filesIn(folderUri: string): string[] {
        try {
            const listing = d.list(folderUri);
            return [...listing.files, ...listing.folders.flatMap(filesIn)];
        } catch (e) {
            logError(`[sdCard] Could not read ${folderUri}: ${errorWithStack(e)}`);
            return [];
        }
    }

    function offer(): boolean {
        const { privateBooksFolder, bloomExternalVolume } = d.sdCardBooks();
        return !privateBooksFolder && !!bloomExternalVolume && !d.canRead(bloomExternalTree(bloomExternalVolume));
    }

    return {
        /** The book and shelf files on the card that the app may read. */
        files(): string[] {
            const root = folder();
            return root ? filesIn(root).filter((uri) => isBookFile(uri) || isShelfFile(uri)) : [];
        },

        /** Whether the book list offers "Show Books on SD Card" (see the contract's `getSdCardOffer`). */
        getOffer: async () => ({ offer: offer() }),

        /**
         * Shows the folder picker at the card's "BloomExternal" folder, then calls `listBooks` if the app may now read
         * it, and gives whether the offer still stands (see the contract's `showBooksOnSdCard`).
         */
        async showBooks(listBooks: () => Promise<unknown>): Promise<{ offer: boolean }> {
            const volume = d.sdCardBooks().bloomExternalVolume;
            if (volume) await d.pickFolder(bloomExternalDocument(volume));
            const stillOffered = offer();
            if (!stillOffered) await listBooks();
            return { offer: stillOffered };
        },
    };
}

/** The books on the SD card, if any. */
export const sdCardBooks = createSdCardBooks(sdCardDevice);

/**
 * Whether a book or shelf is read where it lies, outside the app's own books folder, so that the user may not delete
 * it, as the existing Bloom Reader lets no one delete a book outside its own folder (BookOrShelf.isDeleteable).
 */
export function isReadInPlace(filepath: string, booksFolder: string = Locations.BooksFolder): boolean {
    return !decodeIfEncoded(filepath).startsWith(decodeIfEncoded(booksFolder).replace(/\/?$/, "/"));
}
