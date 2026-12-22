// Preload of the main window, which shows the frontend. A sandboxed preload must be CommonJS.
// The frontend posts each bridge message on its own window, as a string (createWebViewPageTransport in
// packages/shared/src/bridge/webView.ts), and this passes it to the main process.
const { ipcRenderer } = require("electron");

window.addEventListener("message", (event) => {
    // Bloom Player posts to this window too, from its frame; only the page's own messages are the bridge's.
    if (event.source === window && typeof event.data === "string") ipcRenderer.send("bridge-message", event.data);
});
