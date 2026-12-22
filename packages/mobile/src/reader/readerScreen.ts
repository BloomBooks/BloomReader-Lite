import { readerScreenDevice } from "./readerScreenDevice";

/**
 * The orientations that the reader asks the device for, as the existing Bloom Reader asks Android for them:
 * - `any`: the screen follows the device (`SCREEN_ORIENTATION_UNSPECIFIED`, which the book list has);
 * - `portrait`, `landscape`: the screen stays in that orientation, turning only to its reverse
 *   (`SCREEN_ORIENTATION_SENSOR_PORTRAIT`, `SCREEN_ORIENTATION_SENSOR_LANDSCAPE`).
 */
export type Orientation = "any" | "portrait" | "landscape";

/** Which of the device's system bars show. A hidden bar shows for a moment when the user swipes from its edge. */
export type SystemBars = { statusBar: boolean; navigationBar: boolean };

/** What the reader's screen needs from the device. Tests give it a fake. */
export type ReaderScreenDevice = {
    requestOrientation: (orientation: Orientation) => void;
    setSystemBars: (bars: SystemBars) => void;
};

/**
 * How the screen behaves while a book is open, as the existing Bloom Reader's reader screen (ReaderActivity) behaves.
 *
 * Orientation: until Bloom Player reports the book's properties, the screen follows the device. A book that cannot
 * rotate then stays in its own orientation; one that can follows the device.
 *
 * System bars: the status bar is hidden while a book is open. The navigation bar shows while Bloom Player shows its
 * app bar (`showNavBar`, `hideNavBar`). Whether it shows is kept for the next book while the app runs, and starts
 * hidden, as the existing Bloom Reader keeps it in a static field. The bars are set again each time the app comes back
 * to the front, as the existing Bloom Reader sets them in onResume.
 *
 * While a book is open, the app also gives the book the status bar's area (App.tsx), as the existing Bloom Reader's
 * SYSTEM_UI_FLAG_FULLSCREEN does; `subscribe` and `isReading` tell React when.
 *
 * When the book closes, the book list follows the device again and shows both bars, as the existing Bloom Reader's
 * main screen does.
 */
export function createReaderScreen(d: ReaderScreenDevice = readerScreenDevice) {
    let reading = false;
    let navBarShowing = false;
    const listeners = new Set<() => void>();
    const setReading = (value: boolean) => {
        reading = value;
        listeners.forEach((listener) => listener());
    };

    const hideBars = () => d.setSystemBars({ statusBar: false, navigationBar: navBarShowing });

    return {
        /** Whether a book is open. */
        isReading: () => reading,

        /** Calls `listener` when a book opens or closes. Returns a function that stops it. */
        subscribe(listener: () => void): () => void {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },

        bookOpened(): void {
            setReading(true);
            hideBars();
        },

        /** Bloom Player's `reportBookProperties`. Ignored once the book has closed. */
        bookProperties({ canRotate, landscape }: { canRotate: boolean; landscape: boolean }): void {
            if (!reading) return;
            if (canRotate) d.requestOrientation("any");
            else d.requestOrientation(landscape ? "landscape" : "portrait");
        },

        /** Bloom Player's `showNavBar` (true) and `hideNavBar` (false). Ignored once the book has closed. */
        navBar(showing: boolean): void {
            if (!reading) return;
            navBarShowing = showing;
            hideBars();
        },

        /** The app came back to the front. */
        appResumed(): void {
            if (reading) hideBars();
        },

        bookClosed(): void {
            if (!reading) return;
            setReading(false);
            d.requestOrientation("any");
            d.setSystemBars({ statusBar: true, navigationBar: true });
        },
    };
}

export type ReaderScreen = ReturnType<typeof createReaderScreen>;
