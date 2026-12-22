import AsyncStorage from "@react-native-async-storage/async-storage";
import { bloomFolder, showMessage } from "../host/services";
import { OLD_BLOOM_FOLDER_TREE } from "../storage/bloomFolder";
import { File } from "expo-file-system";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import { identify } from "./analytics";
import { DEVICE_ID_FILE, StatsIdDevice } from "./statsId";

/**
 * `deviceId.json` in the `Bloom` folder, as a document in the tree that the folder picker grants. Android's shared
 * storage compares names without regard to case, so this finds the file whatever the case of its name.
 */
const DEVICE_ID_DOCUMENT = `${OLD_BLOOM_FOLDER_TREE}/document/${encodeURIComponent(`primary:Bloom/${DEVICE_ID_FILE}`)}`;

/**
 * The Stats ID's device on Android: AsyncStorage, the `Bloom` folder, read directly with the storage permission or
 * through the Storage Access Framework, and the book list's messages.
 */
export function statsIdDevice(): StatsIdDevice {
    return {
        storage: AsyncStorage,
        canReadBloomFolder: async () => (await bloomFolder.readableUri()) !== undefined,
        deviceIdFileVisible: () => bloomReaderAndroid?.oldBloomFolderFileExists(DEVICE_ID_FILE) ?? false,
        readDeviceIdFile: async () => {
            const folder = await bloomFolder.readableUri();
            if (!folder) return undefined;
            const file = new File(folder === OLD_BLOOM_FOLDER_TREE ? DEVICE_ID_DOCUMENT : `${folder}/${DEVICE_ID_FILE}`);
            return file.exists ? await file.text() : undefined;
        },
        showToast: showMessage,
        identify: ({ project, device }) => identify(project, device),
    };
}
