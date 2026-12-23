import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { ReaderFrame } from "./ReaderFrame";

vi.mock("../api/backend", () => ({
    backend: () => ({ methods: { setHandlesBack: async () => {} }, on: () => () => {} }),
}));

// Tells React that act() wraps each update here, as in a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The elements whose size is watched, each with what hears that it changed. */
let watched: Map<Element, () => void>;
let root: Root;

beforeEach(() => {
    vi.useFakeTimers();
    watched = new Map();
    vi.stubGlobal(
        "ResizeObserver",
        class {
            constructor(private readonly changed: () => void) {}
            observe(element: Element) {
                watched.set(element, this.changed);
            }
            disconnect() {
                watched.clear();
            }
        }
    );
    root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.body.replaceChildren();
});

const openBook = () => act(() => root.render(<ReaderFrame url="about:blank" onClose={() => {}} />));

/** Opens a book whose frame has loaded, and gives what stands for Bloom Player's window with its "resize" events. */
function openLoadedBook() {
    openBook();
    const frame = document.querySelector("iframe")!;
    // happy-dom gives a frame no window and no size.
    const frameWindow = new EventTarget();
    Object.defineProperty(frame, "contentWindow", { value: frameWindow });
    const resized = vi.fn();
    frameWindow.addEventListener("resize", resized);
    frame.dispatchEvent(new Event("load"));

    /** The screen turns, and the system tells Bloom Player's window of it or not. */
    const turn = ({ width, tells }: { width: number; tells: boolean }) => {
        Object.defineProperty(frame, "clientWidth", { value: width, configurable: true });
        watched.get(frame)!();
        if (tells) frameWindow.dispatchEvent(new Event("resize"));
        vi.runAllTimers();
    };
    /** The observer reports the size that the frame has, as it does once when it starts. */
    const observe = () => {
        watched.get(frame)!();
        vi.runAllTimers();
    };
    return { turn, observe, resized };
}

test("Bloom Player hears once of each new size of its frame, whether or not the system tells its window", () => {
    const { turn, resized } = openLoadedBook();
    turn({ width: 750, tells: false });
    expect(resized).toHaveBeenCalledTimes(1);
    turn({ width: 402, tells: true });
    expect(resized).toHaveBeenCalledTimes(2);
    turn({ width: 750, tells: false });
    expect(resized).toHaveBeenCalledTimes(3);
});

test("the first size of the frame is not a change that Bloom Player hears of", () => {
    const { resized, observe } = openLoadedBook();
    observe();
    expect(resized).not.toHaveBeenCalled();
});

test("a turn while the book loads does not hide the turn back from Bloom Player", () => {
    openBook();
    const frame = document.querySelector("iframe")!;
    const setWidth = (width: number) => {
        Object.defineProperty(frame, "clientWidth", { value: width, configurable: true });
        watched.get(frame)!();
        vi.runAllTimers();
    };
    setWidth(750);
    const frameWindow = new EventTarget();
    Object.defineProperty(frame, "contentWindow", { value: frameWindow });
    const resized = vi.fn();
    frameWindow.addEventListener("resize", resized);
    frame.dispatchEvent(new Event("load"));
    setWidth(0);
    expect(resized).toHaveBeenCalledTimes(1);
});

test("a closed book's frame is no longer watched", () => {
    openBook();
    expect(watched.size).toBe(1);
    act(() => root.render(null));
    expect(watched.size).toBe(0);
});

test("a book opens in a WebView that has no ResizeObserver", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    openBook();
    expect(document.querySelector("iframe")).not.toBeNull();
});
