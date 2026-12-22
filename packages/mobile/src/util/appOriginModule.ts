import { requireOptionalNativeModule } from "expo";
import type { ConsoleError } from "../reader/consoleErrors";
import { Locations } from "../constants/Locations";
import { appPages } from "./appOrigin";

/** modules/app-origin, which serves the app's origins on Android. Null elsewhere. */
const appOriginModule = requireOptionalNativeModule<{
    /** Starts serving the origins from these folders (file:// URLs), and gives the origin of the app's pages. */
    install(webRoot: string, thumbs: string, book: string): string;
    addListener(event: "onConsoleError", listener: (error: ConsoleError) => void): { remove(): void };
}>("AppOrigin");

/**
 * Starts the app's origins, before the app's WebView loads its first page. If the module cannot start them, the app
 * shows its pages from file:// URLs, as on iOS, and says so in its log.
 */
function installOrigin(): string | undefined {
    if (!appOriginModule) return undefined;
    try {
        return appOriginModule.install(Locations.WebRootFolder, Locations.ThumbsFolder, Locations.OpenBookFolder);
    } catch (e) {
        console.error("Could not serve the app's pages from the app origin.", e);
        return undefined;
    }
}

/** Where the app's WebView finds the app's pages, the open book and the thumbnails (see appPages). */
export const pages = appPages(installOrigin(), Locations.WebRootFolder);

/**
 * Calls `listener` with each console error that a frame of the app's WebView logs, including a book's activities,
 * which run in frames of their own. Returns a function that stops it. Where there is no app origin, it never calls.
 */
export function onConsoleError(listener: (error: ConsoleError) => void): () => void {
    const subscription = appOriginModule?.addListener("onConsoleError", listener);
    return () => subscription?.remove();
}
