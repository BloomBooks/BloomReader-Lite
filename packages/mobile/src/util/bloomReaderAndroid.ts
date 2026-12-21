import { requireOptionalNativeModule } from "expo";
import type { Orientation } from "../reader/readerScreen";

/** modules/bloom-reader-android: what the app needs from Android that Expo's own modules do not give. Null elsewhere. */
export const bloomReaderAndroid = requireOptionalNativeModule<{
    /** The path of the installed APK. Throws when the app is installed as split APKs. */
    apkPath(): string;
    /** The name that the user gave the device in its settings, or null when it has none or Android would not say. */
    deviceName(): string | null;
    /** The application id, such as "org.sil.bloom.reader.preview". */
    packageName(): string;
    /** The build number (versionCode), as text. */
    versionCode(): string;
    /** The package name of the app that installed this one, or null when Android knows none. */
    installer(): string | null;
    /** Whether the folder "Bloom" at the root of the phone's shared storage exists. */
    oldBloomFolderExists(): boolean;
    /** The name that the app owning a content:// URI gives its file, or null when it gives none. */
    displayName(uri: string): string | null;
    /** Asks for the screen's orientation, as the existing Bloom Reader's reader screen does (see readerScreen.ts). */
    requestOrientation(orientation: Orientation): Promise<void>;
    /** Shows or hides the status bar and the navigation bar, as the existing Bloom Reader's reader screen does. */
    setSystemBars(statusBar: boolean, navigationBar: boolean): Promise<void>;
    /** Hides the on-screen keyboard, as the existing Bloom Reader does for Bloom Library's close_keyboard. */
    hideKeyboard(): Promise<void>;
}>("BloomReaderAndroid");
