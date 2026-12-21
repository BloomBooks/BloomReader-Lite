import { beforeEach, expect, test, vi } from "vite-plus/test";

// The service's own device uses the native module. The tests give it a fake device instead.
vi.mock("../util/bloomReaderAndroid", () => ({ bloomReaderAndroid: null }));

import { createReaderScreen, Orientation, ReaderScreen } from "./readerScreen";

let orientations: Orientation[];
let screen: ReaderScreen;

beforeEach(() => {
    orientations = [];
    screen = createReaderScreen({ requestOrientation: (orientation) => orientations.push(orientation) });
});

test.each<[boolean, boolean, Orientation]>([
    [false, true, "landscape"],
    [false, false, "portrait"],
    [true, true, "any"],
    [true, false, "any"],
])(
    "a book with canRotate %s and landscape %s asks for the orientation %s",
    (canRotate, landscape, orientation) => {
        screen.bookOpened();
        screen.bookProperties({ canRotate, landscape });
        expect(orientations).toEqual([orientation]);
    }
);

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
