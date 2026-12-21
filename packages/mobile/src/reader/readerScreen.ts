import { bloomReaderAndroid } from "../util/bloomReaderAndroid";

/**
 * The orientations that the reader asks the device for, as the existing Bloom Reader asks Android for them:
 * - `any`: the screen follows the device (`SCREEN_ORIENTATION_UNSPECIFIED`, which the book list has);
 * - `portrait`, `landscape`: the screen stays in that orientation, turning only to its reverse
 *   (`SCREEN_ORIENTATION_SENSOR_PORTRAIT`, `SCREEN_ORIENTATION_SENSOR_LANDSCAPE`).
 */
export type Orientation = "any" | "portrait" | "landscape";

/** What the reader's screen needs from the device. Tests give it a fake. */
export type ReaderScreenDevice = {
    requestOrientation: (orientation: Orientation) => void;
};

const device: ReaderScreenDevice = {
    requestOrientation: (orientation) =>
        bloomReaderAndroid
            ?.requestOrientation(orientation)
            .catch((e: unknown) => console.warn(`Could not ask for the orientation ${orientation}.`, e)),
};

/**
 * How the screen behaves while a book is open, as the existing Bloom Reader's reader screen (ReaderActivity) behaves.
 * Until Bloom Player reports the book's properties, the screen follows the device. A book that cannot rotate then
 * stays in its own orientation; one that can follows the device. When the book closes, the book list follows the
 * device again, as the existing Bloom Reader's main screen does.
 */
export function createReaderScreen(d: ReaderScreenDevice = device) {
    let reading = false;

    return {
        bookOpened(): void {
            reading = true;
        },

        /** Bloom Player's `reportBookProperties`. Ignored once the book has closed. */
        bookProperties({ canRotate, landscape }: { canRotate: boolean; landscape: boolean }): void {
            if (!reading) return;
            if (canRotate) d.requestOrientation("any");
            else d.requestOrientation(landscape ? "landscape" : "portrait");
        },

        bookClosed(): void {
            if (!reading) return;
            reading = false;
            d.requestOrientation("any");
        },
    };
}

export type ReaderScreen = ReturnType<typeof createReaderScreen>;
