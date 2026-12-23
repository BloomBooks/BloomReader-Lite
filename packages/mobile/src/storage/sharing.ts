import { serialQueue } from "bloom-reader-shared/util/serialQueue";
import { FileSource, packBundle } from "bloom-reader-shared/books/bundle";
import { decodedFileName } from "bloom-reader-shared/util/FileUtil";
import { File, FileMode } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform, Share } from "react-native";
import { Locations } from "../constants/Locations";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import { bundleDeviceName } from "../util/deviceDetails";
import { errorWithStack, logError } from "../util/ErrorLog";
import { ensureFolder, safeUnlink } from "../util/FileUtil";
import { fileIn } from "../util/Path";

/**
 * What sharing needs from the device. Tests give it a fake. Paths are file:// URLs, or content:// URIs for books on an
 * SD card.
 */
export type ShareDevice = {
    /**
     * Shows the system's share sheet for a file at a file:// URL, the only kind that expo-sharing takes, and resolves
     * when the user has left it.
     */
    shareFile: (path: string, options: { mimeType: string; dialogTitle: string }) => Promise<void>;
    /** Shows the system's share sheet for text. */
    shareText: (options: { text: string; subject: string; dialogTitle: string }) => Promise<void>;
    /** The file:// URL of the app's installed APK. Throws where there is none, or it is split into several. */
    apkUrl: () => string;
    /** The device's name, which names a bundle. */
    deviceName: () => string;
    /** Makes the folder that the shared files go in, if it is missing. */
    ensureFolder: (folder: string) => void;
    /** Copies a file, in place of any file at `to`. */
    copy: (from: string, to: string) => Promise<void>;
    size: (path: string) => number;
    open: (path: string) => FileSource;
    /** Creates an empty file, in place of any file at the path, to write. */
    createFile: (path: string) => {
        write: (bytes: Uint8Array) => Promise<void>;
        close: () => void;
    };
    remove: (path: string) => void;
};

/**
 * What expo-sharing takes to share a file on a platform. On iOS it adds the ending of the MIME type's own files to the
 * name, so a book shared as a zip file would arrive as `Moon.bloompub.zip`, which no Bloom Reader opens. iOS knows the
 * type from the name (see getSentFileTypes in app.config.js).
 */
export const sharingOptions = (os: string, { mimeType, dialogTitle }: { mimeType: string; dialogTitle: string }) =>
    os === "ios" ? { dialogTitle } : { mimeType, dialogTitle };

const device: ShareDevice = {
    shareFile: (path, options) => Sharing.shareAsync(path, sharingOptions(Platform.OS, options)),
    shareText: async ({ text, subject, dialogTitle }) => {
        await Share.share({ message: text, title: subject }, { dialogTitle, subject });
    },
    apkUrl: () => {
        if (!bloomReaderAndroid) throw new Error("Only Android can share the app's APK.");
        return `file://${bloomReaderAndroid.apkPath()}`;
    },
    deviceName: bundleDeviceName,
    ensureFolder,
    copy: (from, to) => new File(from).copy(new File(to), { overwrite: true }),
    size: (path) => new File(path).size,
    open: (path) => {
        const handle = new File(path).open(FileMode.ReadOnly);
        return { read: (length) => handle.readBytes(length), close: () => handle.close() };
    },
    createFile: (path) => {
        const file = new File(path);
        file.create({ overwrite: true });
        const handle = file.open();
        return {
            write: (bytes) => handle.writeBytes(bytes),
            close: () => handle.close(),
        };
    },
    remove: safeUnlink,
};

/** Thrown by the bundle's writer to stop packBundle when the user cancels. */
const CANCELLED = new Error("The user cancelled sharing.");

/**
 * Shares books, shelves and the app through the system's share sheet, as the existing Bloom Reader does. Each share
 * returns once the sheet is shown, without waiting for the user to choose, as the existing Bloom Reader closes its
 * dialog before the sheet shows. A bundle and the APK are written into a folder that the app empties when it starts,
 * each under one name that the next one of its kind replaces, so that the app the user chose can read the file after
 * the sheet closes.
 */
export function createSharing(d: ShareDevice = device) {
    // The last bundle started. Cancel sets its flag, which a bundle that has already ended no longer reads.
    let lastRun = { cancelled: false };
    // The work of the last bundle started, which the next waits for, because both write the same file.
    const bundlesInTurn = serialQueue();

    // The path of a file in the folder of shared files, which it makes if it is missing.
    function shareFilePath(name: string): string {
        d.ensureFolder(Locations.ShareFolder);
        return fileIn(Locations.ShareFolder, name);
    }

    function showShareSheet(path: string, mimeType: string, dialogTitle: string) {
        d.shareFile(path, { mimeType, dialogTitle }).catch((e) =>
            logError(`[sharing] Could not share ${path}: ${errorWithStack(e)}`)
        );
    }

    return {
        /**
         * Shares a book's own file, as the existing Bloom Reader shares one book, or a copy of it when the book is read
         * in place on an SD card through a content:// URI.
         */
        async shareBook(bookPath: string, dialogTitle: string): Promise<void> {
            let path = bookPath;
            if (bookPath.startsWith("content:")) {
                path = shareFilePath(decodedFileName(bookPath));
                try {
                    await d.copy(bookPath, path);
                } catch (e) {
                    logError(`[sharing] Could not copy ${bookPath} to share it: ${errorWithStack(e)}`);
                    throw e;
                }
            }
            showShareSheet(path, "application/zip", dialogTitle);
        },

        /**
         * Writes the books and shelves into `<device name>.bloombundle` and shares it. When the user cancels, or the
         * bundle cannot be written, it deletes the bundle.
         */
        shareBundle(paths: string[], dialogTitle: string): Promise<{ cancelled: boolean }> {
            // The bundle before would be replaced by this one's file, so it stops.
            lastRun.cancelled = true;
            const run = { cancelled: false };
            lastRun = run;
            return bundlesInTurn(() => writeAndShareBundle(run, paths, dialogTitle));
        },

        /** Stops the bundle being written, if any. */
        cancelBundle(): void {
            lastRun.cancelled = true;
        },

        /** Copies the installed APK to `BloomReader.apk` and shares it, as the existing Bloom Reader does. */
        async shareApp(dialogTitle: string): Promise<void> {
            const apkPath = shareFilePath("BloomReader.apk");
            await d.copy(d.apkUrl(), apkPath);
            showShareSheet(apkPath, "application/vnd.android.package-archive", dialogTitle);
        },

        async shareText(options: { text: string; subject: string; dialogTitle: string }): Promise<void> {
            await d.shareText(options);
        },
    };

    async function writeAndShareBundle(
        run: { cancelled: boolean },
        paths: string[],
        dialogTitle: string
    ): Promise<{ cancelled: boolean }> {
        // A bundle cancelled while it waited for the one before writes nothing.
        if (run.cancelled) return { cancelled: true };
        const entries = paths.map((path) => ({
            name: decodedFileName(path),
            size: d.size(path),
            open: () => d.open(path),
        }));
        const bundlePath = shareFilePath(`${fileNameSafe(d.deviceName())}.bloombundle`);
        const sink = d.createFile(bundlePath);
        try {
            try {
                await packBundle(entries, {
                    write: async (bytes) => {
                        if (run.cancelled) throw CANCELLED;
                        await sink.write(bytes);
                    },
                });
            } finally {
                sink.close();
            }
            // The user may cancel while the last bytes are written.
            if (run.cancelled) throw CANCELLED;
        } catch (e) {
            d.remove(bundlePath);
            if (e === CANCELLED) return { cancelled: true };
            throw e;
        }
        showShareSheet(bundlePath, "application/zip", dialogTitle);
        return { cancelled: false };
    }
}

/** A device name with the characters that a file name cannot hold replaced, as a user may type any name. */
function fileNameSafe(name: string): string {
    return name.replace(/[\\/:*?"<>|]/g, "_");
}

export const sharing = createSharing();
