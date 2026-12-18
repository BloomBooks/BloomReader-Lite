// Preload of the window that shows the frontend (packages/web). A sandboxed preload must be CommonJS, and can require
// only electron, so it cannot share code with bridge.mjs: the channel's name is written in both.
// It gives the page `window.bloomReaderLiteBridge`, which is a Transport of packages/shared/src/bridge as it stands.
const { contextBridge, ipcRenderer } = require("electron");

const channel = "bloom-reader-lite:bridge";

contextBridge.exposeInMainWorld("bloomReaderLiteBridge", {
    // invoke rejects when the main process has no handler for the channel, so the frontend's request fails at once
    // instead of waiting for its timeout.
    send: (/** @type {unknown} */ message) => ipcRenderer.invoke(channel, String(message)).then(() => {}),
    onMessage: (/** @type {(message: string) => void} */ callback) => {
        /** @param {unknown} _event @param {unknown} message */
        const listener = (_event, message) => callback(String(message));
        ipcRenderer.on(channel, listener);
        return () => {
            ipcRenderer.removeListener(channel, listener);
        };
    },
});
