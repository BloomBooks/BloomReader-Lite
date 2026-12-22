import AsyncStorage from "@react-native-async-storage/async-storage";
import { showMessage } from "../host/services";
import { OLD_BLOOM_FOLDER_TREE } from "../storage/lostBooks";
import { canReadTree, listFolder } from "../storage/safFolders";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import { fileDisplayName } from "../util/fileDisplayName";
import { identify } from "./analytics";
import { DEVICE_ID_FILE, StatsIdDevice } from "./statsId";

/** The Stats ID's device on Android: AsyncStorage, the `Bloom` folder through the Storage Access Framework, the book list's messages. */
export function statsIdDevice(): StatsIdDevice {
    return {
        storage: AsyncStorage,
        canReadBloomFolder: () => canReadTree(OLD_BLOOM_FOLDER_TREE),
        deviceIdFileVisible: () => bloomReaderAndroid?.oldBloomFolderFileExists(DEVICE_ID_FILE) ?? false,
        // The folder's names are compared without regard to case, as Android's shared storage compares them.
        readDeviceIdFile: async () => {
            if (!canReadTree(OLD_BLOOM_FOLDER_TREE)) return undefined;
            const file = listFolder(OLD_BLOOM_FOLDER_TREE).files.find(
                (entry) => fileDisplayName(entry.uri).toLowerCase() === DEVICE_ID_FILE.toLowerCase()
            );
            return file ? await file.text() : undefined;
        },
        showToast: showMessage,
        identify: ({ project, device }) => identify(project, device),
    };
}
