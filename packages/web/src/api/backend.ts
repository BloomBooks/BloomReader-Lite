import { BridgeClient, createClient } from "bloom-reader-lite-shared/dist/bridge/client";
import {
    createInProcessTransportPair,
    Transport,
} from "bloom-reader-lite-shared/dist/bridge/transport";
import { createWebViewPageTransport } from "bloom-reader-lite-shared/dist/bridge/webView";
import { getQueryParam } from "../util/UrlUtil";
import { startMockBackend } from "./MockBackend";

let client: BridgeClient | undefined;

/**
 * The frontend's connection to its backend. The first call chooses the transport:
 * - with `dev=1` in the URL, the mock backend in this page (a computer's browser, for development);
 * - in Electron, the object that the preload script (packages/electron/src/bridgePreload.cjs) puts on the window;
 * - otherwise the native host of the React Native WebView.
 */
export function backend(): BridgeClient {
    client ??= createClient(chooseTransport());
    return client;
}

function chooseTransport(): Transport {
    if (getQueryParam("dev") === "1") {
        const [frontend, mockBackend] = createInProcessTransportPair();
        startMockBackend(mockBackend);
        return frontend;
    }
    if (window.bloomReaderLiteBridge) return window.bloomReaderLiteBridge;
    return createWebViewPageTransport();
}
