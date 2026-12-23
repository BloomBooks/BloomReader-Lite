import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

// The reader screen's own device. The tests give it a fake device instead.
vi.mock("./readerScreenDevice", () => ({ readerScreenDevice: {} }));

import { createReaderScreen, Orientation, ReaderScreen, SystemBars } from "./readerScreen";

let orientations: Orientation[];
let bars: SystemBars[];
let screen: ReaderScreen;

beforeEach(() => {
    orientations = [];
    bars = [];
    screen = createReaderScreen({
        requestOrientation: (orientation) => orientations.push(orientation),
        setSystemBars: (shown) => bars.push(shown),
    });
});

describe("orientation", () => {
    test.each<[boolean, boolean, Orientation]>([
        [false, true, "landscape"],
        [false, false, "portrait"],
        [true, true, "any"],
        [true, false, "any"],
    ])("a book with canRotate %s and landscape %s asks for the orientation %s", (canRotate, landscape, orientation) => {
        screen.bookOpened();
        screen.bookProperties({ canRotate, landscape });
        expect(orientations).toEqual([orientation]);
    });

    test("opening a book asks for no orientation until Bloom Player reports the book's properties", () => {
        screen.bookOpened();
        expect(orientations).toEqual([]);
    });

    test("closing the book lets the book list follow the device again", () => {
        screen.bookOpened();
        screen.bookProperties({ canRotate: false, landscape: true });
        screen.bookClosed();
        expect(orientations).toEqual(["landscape", "any"]);
    });

    test("properties that arrive after the book has closed change nothing", () => {
        screen.bookOpened();
        screen.bookClosed();
        screen.bookProperties({ canRotate: false, landscape: true });
        expect(orientations).toEqual(["any"]);
    });
});

describe("system bars", () => {
    const hidden = { statusBar: false, navigationBar: false };
    const navigationOnly = { statusBar: false, navigationBar: true };
    const both = { statusBar: true, navigationBar: true };

    test("the first book opens with both bars hidden, and closing it shows them again", () => {
        screen.bookOpened();
        screen.bookClosed();
        expect(bars).toEqual([hidden, both]);
    });

    test("showNavBar shows the navigation bar and hideNavBar hides it, while the status bar stays hidden", () => {
        screen.bookOpened();
        screen.navBar(true);
        screen.navBar(false);
        expect(bars).toEqual([hidden, navigationOnly, hidden]);
    });

    test("the next book opens with the navigation bar as the last book left it", () => {
        screen.bookOpened();
        screen.navBar(true);
        screen.bookClosed();
        bars = [];
        screen.bookOpened();
        expect(bars).toEqual([navigationOnly]);
    });

    test("coming back to the front sets the bars again while a book is open, and leaves the book list's alone", () => {
        screen.appResumed();
        expect(bars).toEqual([]);
        screen.bookOpened();
        screen.navBar(true);
        bars = [];
        screen.appResumed();
        expect(bars).toEqual([navigationOnly]);
    });

    test("showNavBar after the book has closed changes nothing", () => {
        screen.bookOpened();
        screen.bookClosed();
        screen.navBar(true);
        bars = [];
        screen.bookOpened();
        expect(bars).toEqual([hidden]);
    });
});

describe("the bars that show, for the app's layout", () => {
    test("listeners hear of each change, and read the bars as they are then", () => {
        const heard: SystemBars[] = [];
        const stop = screen.subscribe(() => heard.push(screen.systemBars()));
        expect(screen.systemBars()).toEqual({ statusBar: true, navigationBar: true });
        screen.bookOpened();
        screen.navBar(true);
        screen.navBar(true);
        screen.appResumed();
        screen.bookClosed();
        // A second close, as when the page ends after the book has closed.
        screen.bookClosed();
        const changes = [
            { statusBar: false, navigationBar: false },
            { statusBar: false, navigationBar: true },
            { statusBar: true, navigationBar: true },
        ];
        expect(heard).toEqual(changes);
        stop();
        screen.bookOpened();
        expect(heard).toEqual(changes);
    });
});
