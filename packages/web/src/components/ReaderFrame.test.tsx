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
    watched = new Map();
    vi.stubGlobal(
        "ResizeObserver",
        class {
            constructor(private readonly changed: () => void) {}
            observe(element: Element) {
                watched.set(element, this.changed);
            }
            disconnect() {
                watched.forEach((changed, element) => {
                    if (changed === this.changed) watched.delete(element);
                });
            }
        }
    );
    root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

const openBook = () => act(() => root.render(<ReaderFrame url="about:blank" onClose={() => {}} />));

test("Bloom Player hears of each new size of its frame, also when the system sends its window no event", () => {
    openBook();
    const frame = document.querySelector("iframe")!;
    // happy-dom gives a frame no window until its page has loaded.
    const frameWindow = new EventTarget();
    Object.defineProperty(frame, "contentWindow", { value: frameWindow });
    const resized = vi.fn();
    frameWindow.addEventListener("resize", resized);

    watched.get(frame)!();
    expect(resized).toHaveBeenCalledTimes(1);

    act(() => root.render(null));
    expect(watched.size).toBe(0);
});

test("a book opens in a WebView that has no ResizeObserver", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    openBook();
    expect(document.querySelector("iframe")).not.toBeNull();
});
