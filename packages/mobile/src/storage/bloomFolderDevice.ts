import { Directory } from "expo-file-system";
import { PermissionsAndroid, Platform } from "react-native";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import type { BloomFolderDevice } from "./bloomFolder";
import { canReadTree } from "./safFolders";

const STORAGE_PERMISSIONS = [
    PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE,
    PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
];

/** The `Bloom` folder's device on Android: React Native's permissions, and the folder through Expo's file system. */
export const bloomFolderDevice: BloomFolderDevice = {
    apiLevel: Platform.OS === "android" ? Number(Platform.Version) : 0,
    exists: () => bloomReaderAndroid?.oldBloomFolderExists() ?? false,
    fileUrl: () => bloomReaderAndroid?.oldBloomFolderUrl() ?? "",
    hasStoragePermission: async () =>
        (await Promise.all(STORAGE_PERMISSIONS.map((permission) => PermissionsAndroid.check(permission)))).every(
            Boolean
        ),
    requestStoragePermission: async () => {
        const results = await PermissionsAndroid.requestMultiple(STORAGE_PERMISSIONS);
        return STORAGE_PERMISSIONS.every((permission) => results[permission] === PermissionsAndroid.RESULTS.GRANTED);
    },
    canReadTree,
    create: (fileUrl) => {
        try {
            new Directory(fileUrl).create({ idempotent: true });
        } catch (e) {
            console.warn("Could not make the Bloom folder.", e);
        }
    },
};
