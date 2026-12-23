import * as ScreenOrientation from "expo-screen-orientation";
import { StatusBar } from "expo-status-bar";
import type { Orientation, ReaderScreenDevice } from "./readerScreen";

/**
 * Expo's locks for the orientations that the reader asks for. On an iPhone, `any` and `portrait` leave out upside down,
 * which iPhones without a Home button do not have: Expo refuses its lock PORTRAIT there, because that includes it.
 */
const LOCKS: Record<Orientation, ScreenOrientation.OrientationLock> = {
    any: ScreenOrientation.OrientationLock.DEFAULT,
    portrait: ScreenOrientation.OrientationLock.PORTRAIT_UP,
    landscape: ScreenOrientation.OrientationLock.LANDSCAPE,
};

/**
 * The reader screen's device on iOS: expo-screen-orientation turns the screen, and expo-status-bar shows and hides the
 * status bar. An iPhone has no navigation bar. On an iPad, and from iOS 27 also on an iPhone, iOS takes a lock only as a
 * preference, so a book that cannot rotate may still turn with the device. Android's is readerScreenDevice.android.ts.
 */
export const readerScreenDevice: ReaderScreenDevice = {
    requestOrientation: (orientation) => {
        ScreenOrientation.lockAsync(LOCKS[orientation]).catch((e: unknown) =>
            console.warn(`Could not ask for the orientation ${orientation}.`, e)
        );
    },
    setSystemBars: ({ statusBar }) => StatusBar.setHidden(!statusBar),
};
