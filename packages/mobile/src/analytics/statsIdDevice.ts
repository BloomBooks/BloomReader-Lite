import AsyncStorage from "@react-native-async-storage/async-storage";
import { showMessage } from "../host/services";
import { OLD_BLOOM_FOLDER_TREE } from "../storage/lostBooks";
import { File } from "expo-file-system";
import { canReadTree } from "../storage/safFolders";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import { identify } from "./analytics";
import { DEVICE_ID_FILE, StatsIdDevice } from "./statsId";

/**
 * `deviceId.json` in the `Bloom` folder, as a document in the tree that the folder picker grants. Android's shared
 * storage compares names without regard to case, so this finds the file whatever the case of its name.
 */
const DEVICE_ID_DOCUMENT = `${OLD_BLOOM_FOLDER_TREE}/document/${encodeURIComponent(`primary:Bloom/${DEVICE_ID_FILE}`)}`;

/** The Stats ID's device on Android: AsyncStorage, the `Bloom` folder through the Storage Access Framework, the book list's messages. */
export function statsIdDevice(): StatsIdDevice {
    return {
        storage: AsyncStorage,
        canReadBloomFolder: () => canReadTree(OLD_BLOOM_FOLDER_TREE),
        deviceIdFileVisible: () => bloomReaderAndroid?.oldBloomFolderFileExists(DEVICE_ID_FILE) ?? false,
        readDeviceIdFile: async () => {
            if (!canReadTree(OLD_BLOOM_FOLDER_TREE)) return undefined;
            const file = new File(DEVICE_ID_DOCUMENT);
            return file.exists ? await file.text() : undefined;
        },
        showToast: showMessage,
        identify: ({ project, device }) => identify(project, device),
    };
}
