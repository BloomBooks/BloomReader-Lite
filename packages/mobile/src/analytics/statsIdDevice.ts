import AsyncStorage from "@react-native-async-storage/async-storage";
import { Directory, File } from "expo-file-system";
import { ToastAndroid } from "react-native";
import { OLD_BLOOM_FOLDER_TREE } from "../storage/lostBooks";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import { fileDisplayName } from "../util/fileDisplayName";
import { identify } from "./analytics";
import { DEVICE_ID_FILE, StatsIdDevice } from "./statsId";

/** Whether the app may read the `Bloom` folder. Without the user's permission, Android answers that it is not there. */
function canReadBloomFolder(): boolean {
    try {
        return new Directory(OLD_BLOOM_FOLDER_TREE).exists;
    } catch {
        return false;
    }
}

/** The Stats ID's device on Android: AsyncStorage, the `Bloom` folder through the Storage Access Framework, a toast. */
export function statsIdDevice(): StatsIdDevice {
    return {
        storage: AsyncStorage,
        canReadBloomFolder,
        deviceIdFileVisible: () => bloomReaderAndroid?.oldBloomFolderFileExists(DEVICE_ID_FILE) ?? false,
        // The folder's names are compared without regard to case, as Android's shared storage compares them.
        readDeviceIdFile: async () => {
            if (!canReadBloomFolder()) return undefined;
            const file = new Directory(OLD_BLOOM_FOLDER_TREE)
                .list()
                .find(
                    (entry): entry is File =>
                        entry instanceof File &&
                        fileDisplayName(entry.uri).toLowerCase() === DEVICE_ID_FILE.toLowerCase()
                );
            return file ? await file.text() : undefined;
        },
        showToast: (message) => ToastAndroid.show(message, ToastAndroid.LONG),
        identify: ({ project, device }) => identify(project, device),
    };
}
