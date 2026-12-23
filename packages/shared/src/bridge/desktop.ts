import { Listeners, type Transport } from "./transport";

/**
 * What the preload of the desktop app's window puts on the page's window (packages/electron/src/preload.ts), under the
 * name `bloomReaderDesktop`: the bridge's transport between the page and the main process.
 */
export type DesktopBridge = {
    /**
     * Joins the page to the main process: `receive` gets each message that the main process sends, and the function that
     * comes back sends one to it. It works once, for the page's own code, so that nothing else in the page, such as a
     * book's script in Bloom Player's frame, can reach the main process with it. Later calls give undefined.
     */
    connect(receive: (message: string) => void): ((message: string) => void) | undefined;
};

/** The frontend's half. Call it once, in the app's page. */
export function createDesktopPageTransport(bridge: DesktopBridge): Transport {
    const listeners = new Listeners();
    const send = bridge.connect((message) => listeners.deliver(message));
    if (!send) throw new Error("Something else in the page has already joined the bridge.");
    return { send, onMessage: (callback) => listeners.add(callback) };
}
