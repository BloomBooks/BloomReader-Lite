import { bloomReaderAndroid } from "../util/bloomReaderAndroid";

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

const device: ReaderScreenDevice = {
    requestOrientation: (orientation) =>
        bloomReaderAndroid
            ?.requestOrientation(orientation)
            .catch((e: unknown) => console.warn(`Could not ask for the orientation ${orientation}.`, e)),
    setSystemBars: ({ statusBar, navigationBar }) =>
        bloomReaderAndroid
            ?.setSystemBars(statusBar, navigationBar)
            .catch((e: unknown) => console.warn("Could not show or hide the system bars.", e)),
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
 * When the book closes, the book list follows the device again and shows both bars, as the existing Bloom Reader's
 * main screen does.
 */
export function createReaderScreen(d: ReaderScreenDevice = device) {
    let reading = false;
    let navBarShowing = false;

    const hideBars = () => d.setSystemBars({ statusBar: false, navigationBar: navBarShowing });

    return {
        bookOpened(): void {
            reading = true;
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
            reading = false;
            d.requestOrientation("any");
            d.setSystemBars({ statusBar: true, navigationBar: true });
        },
    };
}

export type ReaderScreen = ReturnType<typeof createReaderScreen>;
