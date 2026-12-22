/**
 * The folder "Bloom" at the root of the phone's shared storage, which the existing Bloom Reader used for its books and
 * which Bloom Editor copies books into over USB, as Android's Storage Access Framework names it: the tree that the
 * folder picker grants, and the document that the picker opens at, as the existing Bloom Reader's SAFUtilities names
 * them.
 */
export const OLD_BLOOM_FOLDER_TREE = "content://com.android.externalstorage.documents/tree/primary%3ABloom";
export const OLD_BLOOM_FOLDER_DOCUMENT = "content://com.android.externalstorage.documents/document/primary%3ABloom";

/** What `createBloomFolder` needs from the device. Tests give it a fake. */
export type BloomFolderDevice = {
    /** Android's API level, or 0 on another system. */
    apiLevel: number;
    /** Whether the folder exists, which any app may see. */
    exists(): boolean;
    /** The folder's file:// URL, through which an app with the storage permission reads it. */
    fileUrl(): string;
    /** Whether the app holds READ_EXTERNAL_STORAGE and WRITE_EXTERNAL_STORAGE. */
    hasStoragePermission(): Promise<boolean>;
    /** Asks the user for both, and gives whether both were granted. */
    requestStoragePermission(): Promise<boolean>;
    /** Whether the app may read a tree that the folder picker granted. */
    canReadTree(treeUri: string): boolean;
    /** Makes the folder, if it is not there. */
    create(): void;
};

// Android 10. Android 11 grants no new storage permission, but keeps the one that a phone upgraded from 10 holds.
const LAST_TO_GRANT = 29;
const LAST_TO_KEEP = 30;

/**
 * How the app reads the `Bloom` folder, as the existing Bloom Reader decides it (BaseActivity.haveLegacyStoragePermission
 * and osAllowsGeneralStorageAccess): with the storage permission, which Android 10 and earlier grant and which a phone
 * upgraded to Android 11 keeps, it reads the folder directly; otherwise only through the tree that the user chose in
 * the folder picker.
 */
export function createBloomFolder(d: BloomFolderDevice) {
    const holdsStoragePermission = async () =>
        d.apiLevel > 0 && d.apiLevel <= LAST_TO_KEEP && (await d.hasStoragePermission());
    let created = false;

    /**
     * The URI through which the app may read the folder, or undefined when it may not. With the storage permission,
     * it first makes the folder if it is not there, once per run, as the existing Bloom Reader makes it whenever it
     * holds that permission, because older versions of Bloom Editor expect it.
     */
    async function readableUri(): Promise<string | undefined> {
        if (await holdsStoragePermission()) {
            if (!created) d.create();
            created = true;
            return d.fileUrl();
        }
        return d.canReadTree(OLD_BLOOM_FOLDER_TREE) ? OLD_BLOOM_FOLDER_TREE : undefined;
    }

    return {
        exists: d.exists,
        readableUri,
        canRead: async (): Promise<boolean> => (await readableUri()) !== undefined,

        /** Whether a folder URI is the `Bloom` folder, read either way. */
        isBloomFolder: (uri: string): boolean => uri === OLD_BLOOM_FOLDER_TREE || uri === d.fileUrl(),

        /**
         * The URI of a file directly in the folder, through which the app may read it, or undefined when the app may
         * not read the folder. Through the folder picker's tree, it is a document of that tree; Android's shared
         * storage compares those names without regard to case.
         */
        async fileUri(name: string): Promise<string | undefined> {
            const folder = await readableUri();
            return folder && fileInBloomFolder(folder, name);
        },

        /** Whether the user chose the folder in the folder picker, whatever the storage permission. */
        chosenInPicker: (): boolean => d.canReadTree(OLD_BLOOM_FOLDER_TREE),

        /**
         * On Android 10 and earlier, asks for the storage permission, as the existing Bloom Reader asks before it
         * falls back to the folder picker. Gives whether the app may now read the folder; false where Android grants
         * no such permission.
         */
        async requestPermission(): Promise<boolean> {
            if (d.apiLevel <= 0 || d.apiLevel > LAST_TO_GRANT) return false;
            return d.requestStoragePermission();
        },
    };
}

export type BloomFolder = ReturnType<typeof createBloomFolder>;

/**
 * The URI of a file directly in the folder, given the URI that `readableUri` gave. Through the folder picker's tree, it
 * is a document of that tree.
 */
export function fileInBloomFolder(folderUri: string, name: string): string {
    if (folderUri === OLD_BLOOM_FOLDER_TREE)
        return `${OLD_BLOOM_FOLDER_TREE}/document/${encodeURIComponent(`primary:Bloom/${name}`)}`;
    return `${folderUri}/${name}`;
}
