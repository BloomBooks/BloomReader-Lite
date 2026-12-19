import type { PointerEvent } from "react";
import { useRef } from "react";

/** How long a touch lasts before it is a long press: Android's default long-press timeout (ViewConfiguration). */
export const LONG_PRESS_MS = 500;
// How far, in CSS pixels, a finger may move before the touch is a scroll and not a long press.
const MOVE_TOLERANCE = 10;

/**
 * Long press for the rows of a list. The page in the WebView gets no long-press event of its own, so this times the
 * touch. The returned function gives one row's handlers: `onLongPress` when the touch lasts LONG_PRESS_MS without
 * moving, and `onTap` for a click that does not end a long press. One touch at a time is timed, so the rows share it.
 */
export function useLongPress() {
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const start = useRef({ x: 0, y: 0 });
    const longPressed = useRef(false);

    const cancel = () => {
        clearTimeout(timer.current);
        timer.current = undefined;
    };

    return (onLongPress: () => void, onTap: () => void) => ({
        onPointerDown: (e: PointerEvent) => {
            cancel();
            longPressed.current = false;
            start.current = { x: e.clientX, y: e.clientY };
            timer.current = setTimeout(() => {
                timer.current = undefined;
                longPressed.current = true;
                onLongPress();
            }, LONG_PRESS_MS);
        },
        onPointerMove: (e: PointerEvent) => {
            const moved = Math.hypot(
                e.clientX - start.current.x,
                e.clientY - start.current.y
            );
            if (moved > MOVE_TOLERANCE) cancel();
        },
        onPointerUp: cancel,
        onPointerCancel: cancel,
        onPointerLeave: cancel,
        // A long press in a WebView would otherwise select the row's text or open a menu.
        onContextMenu: (e: { preventDefault(): void }) => e.preventDefault(),
        onClick: (e: { stopPropagation(): void }) => {
            // The row handles its own clicks, so the list does not take one as a tap outside the rows.
            e.stopPropagation();
            if (longPressed.current) longPressed.current = false;
            else onTap();
        },
    });
}
