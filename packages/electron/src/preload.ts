// Preload of the main window, which shows the book list. A sandboxed preload is bundled to one CommonJS file, and may use
// only Electron's own module.
import type { DesktopBridge } from "bloom-reader-shared/bridge/desktop";
import { contextBridge, ipcRenderer, webUtils } from "electron";

let connected = false;
const bridge: DesktopBridge = {
    connect(receive) {
        if (connected) return undefined;
        connected = true;
        ipcRenderer.on("bridge-message", (_event, message: string) => receive(message));
        return (message) => ipcRenderer.send("bridge-message", String(message));
    },
};
contextBridge.exposeInMainWorld("bloomReaderDesktop", bridge);

// Files dropped on the window open, also over a book in Bloom Player's frame, which gets its own drag events.
const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;
function openDroppedFiles(target: Document) {
    target.addEventListener("dragover", (event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        event.dataTransfer!.dropEffect = "copy";
    });
    target.addEventListener("drop", (event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        // A picture dragged from a page counts as a file, but has no path.
        const paths = [...event.dataTransfer!.files].map((file) => webUtils.getPathForFile(file)).filter(Boolean);
        ipcRenderer.send("open-files", paths);
    });
}
openDroppedFiles(document);
// A frame's load event does not bubble, but can be caught on its way down to the frame. Only the app's own pages give
// their document; the frame of a book's activity gives none, and takes no files.
document.addEventListener(
    "load",
    (event) => {
        if (event.target instanceof HTMLIFrameElement && event.target.contentDocument)
            openDroppedFiles(event.target.contentDocument);
    },
    true
);
