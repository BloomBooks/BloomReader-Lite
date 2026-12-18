// The main process's half of the bridge to the frontend; bridgePreload.cjs is the page's half. A backend gives the
// transport that this makes to createServer in packages/shared/src/bridge. No backend does yet (see the README).

/** Also written in bridgePreload.cjs. */
export const bridgeChannel = "bloom-reader-lite:bridge";

/**
 * A Transport (packages/shared/src/bridge/transport.ts) between the main process and the frontend in one window.
 * Messages from any other page, such as Bloom Library's, are refused.
 * @param {Pick<import("electron").IpcMain, "handle" | "removeHandler">} ipcMain
 * @param {Pick<import("electron").WebContents, "send">} webContents The frontend's.
 */
export function createMainTransport(ipcMain, webContents) {
    /** @type {Set<(message: string) => void>} */
    const callbacks = new Set();
    ipcMain.handle(bridgeChannel, (event, message) => {
        if (event.sender !== webContents) throw new Error("This page may not use the bridge.");
        for (const callback of callbacks) callback(String(message));
    });
    return {
        /** @param {string} message */
        send: (message) => webContents.send(bridgeChannel, message),
        /** @param {(message: string) => void} callback */
        onMessage: (callback) => {
            callbacks.add(callback);
            return () => {
                callbacks.delete(callback);
            };
        },
        close: () => ipcMain.removeHandler(bridgeChannel),
    };
}
