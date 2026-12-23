import { requireNativeModule } from "expo";
import type { ConsoleError } from "../reader/consoleErrors";
import { Locations } from "../constants/Locations";
import { appPages } from "./appOrigin";

/** modules/app-origin, which serves the app's origins. */
const appOriginModule = requireNativeModule<{
    /** Starts serving the origins from these folders (file:// URLs), and gives the origin of the app's pages. */
    install(webRoot: string, thumbs: string, book: string): string;
    addListener(event: "onConsoleError", listener: (error: ConsoleError) => void): { remove(): void };
}>("AppOrigin");

/**
 * Where the app's WebView finds the app's pages, the open book and the thumbnails (see appPages). The origins start as
 * this loads, before the app's WebView loads its first page.
 */
export const pages = appPages(
    appOriginModule.install(Locations.WebRootFolder, Locations.ThumbsFolder, Locations.OpenBookFolder)
);

/**
 * Calls `listener` with each console error that a frame of the app's WebView logs, including a book's activities,
 * which run in frames of their own. Returns a function that stops it. On iOS it never calls, because WebKit does not
 * give an app the console of its pages.
 */
export function onConsoleError(listener: (error: ConsoleError) => void): () => void {
    const subscription = appOriginModule.addListener("onConsoleError", listener);
    return () => subscription.remove();
}
