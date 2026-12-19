import { useCallback, useState } from "react";

// The page keeps the path in sessionStorage, because the page loads again when a book closes, and the existing Bloom
// Reader then shows the shelf that the book was opened from. sessionStorage lasts as long as the WebView, so the app
// starts again at the top level.
const STORAGE_KEY = "bloomReader.shelfPath";

function readPath(): string[] {
    try {
        const path: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "[]");
        return Array.isArray(path) ? path.filter((id) => typeof id === "string") : [];
    } catch {
        return [];
    }
}

function writePath(path: string[]) {
    try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(path));
    } catch (e) {
        console.warn("Could not keep the shelf that the book list shows.", e);
    }
}

/**
 * The shelves that the book list has opened, from the top level down: the ids of the shelf that it shows and of the
 * shelves that hold it, as the existing Bloom Reader stacks a ShelfActivity for each.
 */
export function useShelfPath() {
    const [path, setPath] = useState(readPath);
    const change = useCallback((newPath: string[]) => {
        writePath(newPath);
        setPath(newPath);
    }, []);
    return { path, setPath: change };
}
