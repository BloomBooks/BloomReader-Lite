import * as Linking from "expo-linking";

/**
 * Opens a link outside the app: a web address in the device's browser, a mailto: address in its email app. As in the
 * existing Bloom Reader, a link that no app can open does nothing.
 */
export async function openInDeviceBrowser(url: string): Promise<void> {
    try {
        await Linking.openURL(url);
    } catch (e) {
        console.warn(`Could not open ${url}.`, e);
    }
}
