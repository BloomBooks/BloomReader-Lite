import { requireOptionalNativeModule } from "expo";
import type { ProviderLocation } from "../analytics/location";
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
    /** Whether a file in the "Bloom" folder can be seen without permission to read the folder. */
    oldBloomFolderFileExists(name: string): boolean;
    /**
     * Where the books on a removable SD card are: the file:// URL of the folder "Books" in the app's own folder there,
     * or else the card's volume id when it has a folder "BloomExternal" at its root (see storage/sdCard.ts).
     */
    sdCardBooks(): { privateBooksFolder: string | null; bloomExternalVolume: string | null };
    /** The name that the app owning a content:// URI gives its file, or null when it gives none. */
    displayName(uri: string): string | null;
    /** Whether the device's location service is on. */
    isLocationEnabled(): boolean;
    /** The last location that each location provider knows (see ProviderLocation); empty without the permission. */
    lastKnownLocations(): ProviderLocation[];
    /** Asks for a location every hour, so that the last known location stays recent. Does nothing without permission. */
    keepLocationCurrent(): void;
    /** Asks for the screen's orientation, as the existing Bloom Reader's reader screen does (see readerScreen.ts). */
    requestOrientation(orientation: Orientation): Promise<void>;
    /** Shows or hides the status bar and the navigation bar, as the existing Bloom Reader's reader screen does. */
    setSystemBars(statusBar: boolean, navigationBar: boolean): Promise<void>;
    /** Hides the on-screen keyboard, as the existing Bloom Reader does for Bloom Library's close_keyboard. */
    hideKeyboard(): Promise<void>;
}>("BloomReaderAndroid");
