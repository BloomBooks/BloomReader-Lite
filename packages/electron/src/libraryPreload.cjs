// Preload of the library's site and of its bar. A sandboxed preload must be CommonJS.
// Bloom Library sends messages to the app through an object that the Android Bloom Reader provides, and the bar's
// buttons use the same object.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ParentProxy", {
    postMessage: (/** @type {unknown} */ messageType) => ipcRenderer.send("library-message", String(messageType)),
});
