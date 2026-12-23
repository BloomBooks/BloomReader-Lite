import Constants from "expo-constants";
import { bloomReaderAndroid } from "./bloomReaderAndroid";

/** The existing Bloom Reader's app id, which this app takes when it replaces that app. */
const EXISTING_BLOOM_READER_ID = "org.sil.bloom.reader";

/** The app's package name, such as "org.sil.bloom.reader.preview". */
export const appId = (): string => bloomReaderAndroid?.packageName() ?? Constants.expoConfig?.android?.package ?? "";

/**
 * The RELEASE_CHANNEL that this build was made for (see app.config.js), or undefined for a development build and for
 * every build of the preview, which has an app id of its own until this app takes the existing Bloom Reader's. What only
 * the app that replaces the existing Bloom Reader does depends on it, and so starts by itself when the id changes.
 */
export function publishedChannel(): string | undefined {
    if (__DEV__ || appId() !== EXISTING_BLOOM_READER_ID) return undefined;
    const releaseChannel: unknown = Constants.expoConfig?.extra?.releaseChannel;
    return typeof releaseChannel === "string" ? releaseChannel : undefined;
}
