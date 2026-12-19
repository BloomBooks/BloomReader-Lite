import { FileSource, packBundle } from "@shared/books/bundle";
import { decodeIfEncoded, nameFromPath } from "@shared/util/FileUtil";
import { requireOptionalNativeModule } from "expo";
import { File, FileMode } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Share } from "react-native";
import { Locations } from "../constants/Locations";
import { ensureFolder, safeUnlink } from "../util/FileUtil";
import { fileIn } from "./openFiles";

// modules/app-sharing, which only Android has.
const native = requireOptionalNativeModule<{
    apkPath(): string;
    deviceName(): string;
}>("AppSharing");

/** What sharing needs from the device. Tests give it a fake. Paths are file:// URLs. */
export type ShareDevice = {
    /** Shows the system's share sheet for a file, and resolves when the user has left it. */
    shareFile: (path: string, options: { mimeType: string; dialogTitle: string }) => Promise<void>;
    /** Shows the system's share sheet for text. */
    shareText: (options: { text: string; subject: string; dialogTitle: string }) => Promise<void>;
    /** The file:// URL of the app's installed APK. Throws where there is none. */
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

const device: ShareDevice = {
    shareFile: (path, options) => Sharing.shareAsync(path, options),
    shareText: async ({ text, subject, dialogTitle }) => {
        await Share.share({ message: text, title: subject }, { dialogTitle, subject });
    },
    apkUrl: () => {
        if (!native) throw new Error("Only Android can share the app's APK.");
        return `file://${native.apkPath()}`;
    },
    deviceName: () => native?.deviceName() ?? "my",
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
    // The bundle being written, if any.
    let currentBundle: { cancelled: boolean } | undefined;

    // The path of a file in the folder of shared files, which it makes if it is missing.
    function shareFilePath(name: string): string {
        d.ensureFolder(Locations.ShareFolder);
        return fileIn(Locations.ShareFolder, name);
    }

    function showShareSheet(path: string, mimeType: string, dialogTitle: string) {
        d.shareFile(path, { mimeType, dialogTitle }).catch((e) =>
            console.warn(`Could not share ${path}.`, e)
        );
    }

    return {
        /** Shares a book's own file, as the existing Bloom Reader shares one book. */
        shareBook(bookPath: string, dialogTitle: string): void {
            showShareSheet(bookPath, "application/zip", dialogTitle);
        },

        /**
         * Writes the books and shelves into `<device name>.bloombundle` and shares it. When the user cancels, or the
         * bundle cannot be written, it deletes the bundle.
         */
        async shareBundle(paths: string[], dialogTitle: string): Promise<{ cancelled: boolean }> {
            const entries = paths.map((path) => ({
                name: decodeIfEncoded(nameFromPath(path)),
                size: d.size(path),
                open: () => d.open(path),
            }));
            const run = { cancelled: false };
            currentBundle = run;
            const bundlePath = shareFilePath(`${d.deviceName()}.bloombundle`);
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
            } catch (e) {
                d.remove(bundlePath);
                if (e === CANCELLED) return { cancelled: true };
                throw e;
            } finally {
                if (currentBundle === run) currentBundle = undefined;
            }
            showShareSheet(bundlePath, "application/zip", dialogTitle);
            return { cancelled: false };
        },

        /** Stops the bundle being written, if any. */
        cancelBundle(): void {
            if (currentBundle) currentBundle.cancelled = true;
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
}

export const sharing = createSharing();
