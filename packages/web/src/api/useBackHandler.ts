import { warn } from "./warn";
import { useEffect, useEffectEvent } from "react";
import { backend } from "./backend";

// The things that Android's Back button closes, oldest first. Back closes the newest: a dialog opens after what raised
// it, a selection after the shelf that it is on, the drawer only over the top level, and a book over all of them.
const stack: (() => void)[] = [];
let stopListening: (() => void) | undefined;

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
    report(stack.length > 0);
}

/**
 * While `active`, Android's Back button calls `onBack` instead of leaving the app, unless something that became active
 * later is still active.
 */
export function useBackHandler(active: boolean, onBack: () => void) {
    const handle = useEffectEvent(onBack);
    // An effect, because the Back button is in the native host, outside React.
    useEffect(() => {
        if (!active) return;
        const entry = () => handle();
        stack.push(entry);
        if (stack.length === 1) {
            stopListening = backend().on("backPressed", () => stack[stack.length - 1]?.());
            report(true);
        }
        return () => {
            stack.splice(stack.indexOf(entry), 1);
            if (stack.length > 0) return;
            stopListening?.();
            stopListening = undefined;
            report(false);
        };
    }, [active]);
}
