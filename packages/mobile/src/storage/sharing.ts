import { createSharing } from "bloom-reader-shared/backend/sharing";
import { File, FileMode } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform, Share } from "react-native";
import { Locations } from "../constants/Locations";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import { bundleDeviceName } from "../util/deviceDetails";
import { logError } from "../util/ErrorLog";
import { ensureFolder, safeUnlink } from "../util/FileUtil";

/**
 * What expo-sharing takes to share a file on a platform. On iOS it adds the ending of the MIME type's own files to the
 * name, so a book shared as a zip file would arrive as `Moon.bloompub.zip`, which no Bloom Reader opens. iOS knows the
 * type from the name (see getSentFileTypes in app.config.js).
 */
export const sharingOptions = (os: string, { mimeType, dialogTitle }: { mimeType: string; dialogTitle: string }) =>
    os === "ios" ? { dialogTitle } : { mimeType, dialogTitle };

/** Shares through the phone's share sheet (see createSharing). */
export const sharing = createSharing({
    shareFolder: Locations.ShareFolder,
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
    logError,
});
