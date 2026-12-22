import { warn } from "./warn";
import { useEffect, useEffectEvent } from "react";
import { backend } from "./backend";

/**
 * The layers of the things that Android's Back button closes, from the lowest to the highest, in the order in which
 * they cover each other on the screen: a selection is on the shelf that shows, the drawer slides over the list, a book
 * covers all three, and a dialog shows over whatever raised it, a book included. Back closes what is in the highest
 * layer, so the order in which components register does not matter.
 */
const LAYERS = ["shelf", "selection", "drawer", "book", "dialog"] as const;
export type BackLayer = (typeof LAYERS)[number];

type Entry = { layer: BackLayer; onBack: () => void };

// What Back can close now, in the order in which each became active.
const entries: Entry[] = [];
let stopListening: (() => void) | undefined;

/**
 * Of the entries, given oldest first, the one that Back closes: the one in the highest layer, and of several in that
 * layer, such as a dialog over a dialog, the newest.
 */
export function closedByBack<T extends { layer: BackLayer }>(active: readonly T[]): T | undefined {
    let top: T | undefined;
    for (const entry of active)
        if (!top || LAYERS.indexOf(entry.layer) >= LAYERS.indexOf(top.layer)) top = entry;
    return top;
}

function report(handles: boolean) {
    backend()
        .methods.setHandlesBack({ handles })
        .catch(warn("Could not report what Back closes."));
}

/**
 * Tells the native host whether the page has something that Back closes. The book list calls it as it loads, because
 * the host still holds what the page before said when the host had to replace its WebView.
 */
export function reportHandlesBack() {
    report(entries.length > 0);
}

/**
 * While `active`, Android's Back button calls `onBack` instead of leaving the app, unless something in a higher layer,
 * or something that became active later in the same layer, is still active.
 */
export function useBackHandler(layer: BackLayer, active: boolean, onBack: () => void) {
    const handle = useEffectEvent(onBack);
    // An effect, because the Back button is in the native host, outside React.
    useEffect(() => {
        if (!active) return;
        const entry: Entry = { layer, onBack: () => handle() };
        entries.push(entry);
        if (entries.length === 1) {
            stopListening = backend().on("backPressed", () => closedByBack(entries)?.onBack());
            report(true);
        }
        return () => {
            entries.splice(entries.indexOf(entry), 1);
            if (entries.length > 0) return;
            stopListening?.();
            stopListening = undefined;
            report(false);
        };
    }, [active, layer]);
}
