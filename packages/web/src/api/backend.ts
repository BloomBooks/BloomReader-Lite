import { BridgeClient, createClient } from "bloom-reader-shared/bridge/client";
import { createDesktopPageTransport } from "bloom-reader-shared/bridge/desktop";
import {
    createInProcessTransportPair,
    Transport,
} from "bloom-reader-shared/bridge/transport";
import { createWebViewPageTransport } from "bloom-reader-shared/bridge/webView";
import { getQueryParam } from "../util/UrlUtil";

let client: BridgeClient | undefined;

/**
 * The frontend's connection to its backend. The first call chooses the transport:
 * - with `dev=1` in the URL of a development build, the mock backend in this page (a computer's browser);
 * - in the desktop app's window, the main process of Electron;
 * - otherwise the native host of the React Native WebView.
 */
export function backend(): BridgeClient {
    client ??= createClient(chooseTransport());
    return client;
}

function chooseTransport(): Transport {
    // Vite replaces DEV with false in the build that ships, which then leaves the mock backend out.
    if (import.meta.env.DEV && getQueryParam("dev") === "1") return mockBackendTransport();
    if (window.bloomReaderDesktop) return createDesktopPageTransport(window.bloomReaderDesktop);
    return createWebViewPageTransport();
}

/** A transport to the mock backend, which holds what the frontend sends until the mock backend has loaded. */
function mockBackendTransport(): Transport {
    const [frontend, mockBackend] = createInProcessTransportPair();
    const started = import("./MockBackend").then(({ startMockBackend }) => startMockBackend(mockBackend));
    return {
        ...frontend,
        send: (message) => void started.then(() => frontend.send(message)),
    };
}
