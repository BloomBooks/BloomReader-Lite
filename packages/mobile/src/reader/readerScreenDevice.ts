import type { ReaderScreenDevice } from "./readerScreen";

/**
 * The reader screen's device where the app does not turn the screen or hide the system bars: iOS, which stays
 * portrait. Android's is readerScreenDevice.android.ts.
 */
export const readerScreenDevice: ReaderScreenDevice = {
    requestOrientation: () => {},
    setSystemBars: () => {},
};
