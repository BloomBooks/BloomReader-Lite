import type { Transport } from "bloom-reader-lite-shared/dist/bridge/transport";
import type { BloomReaderLiteWindowObject } from "bloom-reader-lite-shared/dist/bridge/webView";

declare global {
    interface Window {
        /** Set by the WebView transport, for the native host to deliver messages to. */
        bloomReaderLite?: BloomReaderLiteWindowObject;
        /** Set by Electron's preload script. */
        bloomReaderLiteBridge?: Transport;
    }
}

// Apparently if your tsconfig.json has isolatedModules: true, you need to add this export {} workaround.
// See the comments in https://stackoverflow.com/a/68328575
export {};
