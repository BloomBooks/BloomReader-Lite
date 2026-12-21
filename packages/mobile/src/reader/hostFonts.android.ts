import type { Asset } from "expo-asset";

/**
 * On Android, modules/app-origin serves the Andika fonts from its own assets under the names that Bloom Player asks
 * for, so the app copies none as it starts, and the fonts are not in the app a second time as Expo assets. iOS copies
 * them (hostFonts.ts).
 */
export function hostFonts(): [requestedName: string, font: Asset][] {
    return [];
}
