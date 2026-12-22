import * as NavigationBar from "expo-navigation-bar";
import * as ScreenOrientation from "expo-screen-orientation";
import { StatusBar } from "expo-status-bar";
import type { Orientation, ReaderScreenDevice } from "./readerScreen";

/**
 * Expo's locks for the orientations that the reader asks for, which Android takes as the existing Bloom Reader's
 * SCREEN_ORIENTATION_UNSPECIFIED, SCREEN_ORIENTATION_SENSOR_PORTRAIT and SCREEN_ORIENTATION_SENSOR_LANDSCAPE.
 */
const LOCKS: Record<Orientation, ScreenOrientation.OrientationLock> = {
    any: ScreenOrientation.OrientationLock.DEFAULT,
    portrait: ScreenOrientation.OrientationLock.PORTRAIT,
    landscape: ScreenOrientation.OrientationLock.LANDSCAPE,
};

/**
 * The reader screen's device on Android: expo-screen-orientation turns the screen, and expo-status-bar and
 * expo-navigation-bar show and hide the bars. expo-navigation-bar sets the window's bars to show for a moment on a
 * swipe from their edge while hidden, as the existing Bloom Reader's SYSTEM_UI_FLAG_IMMERSIVE_STICKY does.
 */
export const readerScreenDevice: ReaderScreenDevice = {
    requestOrientation: (orientation) => {
        ScreenOrientation.lockAsync(LOCKS[orientation]).catch((e: unknown) =>
            console.warn(`Could not ask for the orientation ${orientation}.`, e)
        );
    },
    setSystemBars: ({ statusBar, navigationBar }) => {
        StatusBar.setHidden(!statusBar);
        // The status bar is hidden only while a book is open. SystemBarsLayout is then black behind the navigation bar, and white
        // behind it otherwise.
        NavigationBar.setStyle(statusBar ? "dark" : "light");
        NavigationBar.setVisibilityAsync(navigationBar ? "visible" : "hidden").catch((e: unknown) =>
            console.warn("Could not show or hide the navigation bar.", e)
        );
    },
};
