import { Paths } from "expo-file-system";

/** The folder, as a file:// URL, that holds what the app keeps: on Android, its own files folder. */
export const appFolder: string = Paths.document.uri;
