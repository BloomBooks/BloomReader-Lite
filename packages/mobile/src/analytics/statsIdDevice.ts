import AsyncStorage from "@react-native-async-storage/async-storage";
import { bloomFolder, showMessage } from "../host/services";
import { File } from "expo-file-system";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import { identify } from "./analytics";
import { DEVICE_ID_FILE, StatsIdDevice } from "./statsId";

/**
 * The Stats ID's device on Android: AsyncStorage, the `Bloom` folder, read directly with the storage permission or
 * through the Storage Access Framework, and the book list's messages.
 */
export function statsIdDevice(): StatsIdDevice {
    return {
        storage: AsyncStorage,
        canReadBloomFolder: bloomFolder.canRead,
        deviceIdFileVisible: () => bloomReaderAndroid?.oldBloomFolderFileExists(DEVICE_ID_FILE) ?? false,
        readDeviceIdFile: async () => {
            const uri = await bloomFolder.fileUri(DEVICE_ID_FILE);
            if (!uri) return undefined;
            const file = new File(uri);
            return file.exists ? await file.text() : undefined;
        },
        showToast: showMessage,
        identify: ({ project, device }) => identify(project, device),
    };
}
