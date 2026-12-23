// Preload of Bloom Library's site and of the bar above it. A sandboxed preload is bundled to one CommonJS file, and may
// use only Electron's own module.
// Bloom Library sends messages to the app through an object that the Android Bloom Reader provides, and the bar's
// buttons use the same object.
import { contextBridge, ipcRenderer } from "electron";
import { openDroppedFiles } from "./dropFiles";

contextBridge.exposeInMainWorld("ParentProxy", {
    postMessage: (messageType: unknown) => ipcRenderer.send("library-message", String(messageType)),
});

openDroppedFiles(document);
