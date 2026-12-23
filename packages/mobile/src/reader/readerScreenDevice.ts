import * as ScreenOrientation from "expo-screen-orientation";
import { StatusBar } from "expo-status-bar";
import { Dimensions } from "react-native";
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

/** How long to wait for the screen to turn upright. iOS may refuse to turn it, such as on an iPad with two apps on the screen. */
const TURN_TIMEOUT = 2000;

/** How long iOS has to take in a request for the upright screen, which it answers within a few hundredths of a second. */
const REQUEST_WAIT = 500;

/** Whether the screen was upright when a landscape book turned it, so that it must turn back. */
let turnedFromUpright = false;
/** Whether it has turned back since. The window's shape does not say so, because it is still upright as a turn begins. */
let hasTurnedBack = false;
let requests = 0;

/**
 * Turns the screen. iOS lets the screen stay as it is when it may follow the device again, so after a landscape book the
 * list would stay sideways on a phone that is held upright, or whose own rotation lock is on. So the screen is first
 * turned back upright if it was so when the book turned it. It is not turned back sideways after an upright book, because
 * the user may have turned the phone upright to read it. Each wait may see a newer request, which then has the say.
 *
 * Once the screen may follow the device again, iOS turns it to the orientation that the app last requested, which is the
 * landscape book's. As iOS's own log shows, the lock that turns the screen upright sends iOS no such request, but the
 * same lock on the upright screen does. iOS must have taken it in before the screen may follow the device, or the
 * landscape book's still counts: neither the second lock nor the wait is enough without the other.
 */
async function turnScreen(orientation: Orientation): Promise<void> {
    const request = ++requests;
    if (orientation === "landscape") {
        const now = await ScreenOrientation.getOrientationAsync();
        if (request !== requests) return;
        if (!isSideways(now)) turnedFromUpright = true;
        hasTurnedBack = false;
    } else if (orientation === "any" && turnedFromUpright) {
        if (!hasTurnedBack) {
            const upright = turnedUpright();
            await ScreenOrientation.lockAsync(LOCKS.portrait);
            await upright;
            if (request !== requests) return;
            hasTurnedBack = true;
        }
        await ScreenOrientation.lockAsync(LOCKS.portrait);
        await new Promise((resolve) => setTimeout(resolve, REQUEST_WAIT));
        if (request !== requests) return;
        turnedFromUpright = false;
    } else {
        turnedFromUpright = false;
    }
    await ScreenOrientation.lockAsync(LOCKS[orientation]);
}

function isWindowSideways(): boolean {
    const { width, height } = Dimensions.get("window");
    return width > height;
}

/** Expo does not know the orientation after it turned the screen of a phone that lies flat, but the window's shape tells. */
const isSideways = (orientation: ScreenOrientation.Orientation) =>
    orientation === ScreenOrientation.Orientation.UNKNOWN
        ? isWindowSideways()
        : orientation === ScreenOrientation.Orientation.LANDSCAPE_LEFT ||
          orientation === ScreenOrientation.Orientation.LANDSCAPE_RIGHT;

/**
 * Ends when the screen has turned upright, or when it has had long enough to. Expo sends its event when a turn has ended.
 * When it did not know the orientation, it also sends one as it asks for the turn, and a screen that may follow the
 * device again then would not turn. So an event counts only once the window is upright.
 */
function turnedUpright(): Promise<void> {
    return new Promise((resolve) => {
        const done = () => {
            clearTimeout(timeout);
            subscription.remove();
            resolve();
        };
        const timeout = setTimeout(done, TURN_TIMEOUT);
        const subscription = ScreenOrientation.addOrientationChangeListener(() => {
            if (!isWindowSideways()) done();
        });
    });
}

/**
 * The reader screen's device on iOS: expo-screen-orientation turns the screen, and expo-status-bar shows and hides the
 * status bar. An iPhone has no navigation bar. On an iPad, and from iOS 27 also on an iPhone, iOS takes a lock only as a
 * preference, so a book that cannot rotate may still turn with the device. Android's is readerScreenDevice.android.ts.
 */
export const readerScreenDevice: ReaderScreenDevice = {
    requestOrientation: (orientation) => {
        turnScreen(orientation).catch((e: unknown) =>
            console.warn(`Could not ask for the orientation ${orientation}.`, e)
        );
    },
    setSystemBars: ({ statusBar }) => StatusBar.setHidden(!statusBar),
};
