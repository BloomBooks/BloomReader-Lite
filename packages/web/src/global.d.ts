import type { DesktopBridge } from "bloom-reader-shared/bridge/desktop";
import type { BloomReaderWindowObject } from "bloom-reader-shared/bridge/webView";

declare global {
    interface Window {
        /** Set by the WebView transport, for the native host to deliver messages to. */
        bloomReader?: BloomReaderWindowObject;
        /** Set by the preload of the desktop app's window. */
        bloomReaderDesktop?: DesktopBridge;
    }
}

// Apparently if your tsconfig.json has isolatedModules: true, you need to add this export {} workaround.
// See the comments in https://stackoverflow.com/a/68328575
export {};
