import { requireOptionalNativeModule } from "expo";
import type { ProviderLocation } from "../analytics/location";

/** modules/bloom-reader-android: what the app needs from Android that Expo's own modules do not give. Null elsewhere. */
export const bloomReaderAndroid = requireOptionalNativeModule<{
    /**
     * Hears whether the app is on the screen, also under a dialog of Android's: once as the first listener is added, and
     * then at each change.
     */
    addListener(event: "onAppVisibility", listener: (event: { visible: boolean }) => void): { remove(): void };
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
    /** The file:// URL of the "Bloom" folder, which the app reads directly while it holds the storage permission. */
    oldBloomFolderUrl(): string;
    /** Whether a file in the "Bloom" folder can be seen without permission to read the folder. */
    oldBloomFolderFileExists(name: string): boolean;
    /** Whether the app runs in Firebase Test Lab, as the system setting "firebase.test.lab" says. */
    inFirebaseTestLab(): boolean;
    /** Whether Android recreated the app's activity from its saved state, rather than starting it afresh. */
    activityRecreated(): boolean;
    /** The URLs that other apps have opened the app with since the last call, apart from the one that first started it. */
    takeSentUrls(): string[];
    /**
     * Where the books on a removable SD card are: the file:// URL of the folder "Books" in the app's own folder there,
     * or else the card's volume id when it has a folder "BloomExternal" at its root (see storage/sdCard.ts).
     */
    sdCardBooks(): { privateBooksFolder: string | null; bloomExternalVolume: string | null };
    /** The name that the app owning a content:// URI gives its file, or null when it gives none. */
    displayName(uri: string): string | null;
    /**
     * The names of the files in the zip at a file:// URL, folders left out, each with its folders before it, such as
     * "audio/a.mp3". Rejects when the file is not a zip.
     */
    zipEntryNames(fileUrl: string): Promise<string[]>;
    /** Rejects unless every entry of the zip at a file:// URL can be read to its end. It unpacks nothing. */
    checkZip(fileUrl: string): Promise<void>;
    /** The text of one entry of the zip at a file:// URL, or null when the zip has no such entry. */
    zipEntryText(fileUrl: string, entryName: string): Promise<string | null>;
    /** Saves one entry of the zip at a file:// URL as the file at another, in place of any file there. */
    saveZipEntry(fileUrl: string, entryName: string, toFileUrl: string): Promise<void>;
    /** The last location that each location provider knows (see ProviderLocation); empty without the permission. */
    lastKnownLocations(): ProviderLocation[];
    /** Ends the app's process and starts the app again in a new one, as the existing Bloom Reader's Restart does. */
    restartApp(): void;
    /** Hides the on-screen keyboard, as the existing Bloom Reader does for Bloom Library's close_keyboard. */
    hideKeyboard(): Promise<void>;
}>("BloomReaderAndroid");
