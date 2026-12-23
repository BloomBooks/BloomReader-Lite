// For the preloads: a file dropped on any of the window's pages opens.
import { ipcRenderer, webUtils } from "electron";

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;

/** Opens the files that the user drops on a document. An event that the page's own script made does nothing. */
export function openDroppedFiles(target: Document) {
    target.addEventListener("dragover", (event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        event.dataTransfer!.dropEffect = "copy";
    });
    target.addEventListener("drop", (event) => {
        if (!event.isTrusted || !hasFiles(event)) return;
        event.preventDefault();
        // A picture dragged from a page counts as a file, but has no path.
        const paths = [...event.dataTransfer!.files].map((file) => webUtils.getPathForFile(file)).filter(Boolean);
        ipcRenderer.send("open-files", paths);
    });
}
