import { act, type FunctionComponent } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { type BackLayer, useBackHandler } from "./useBackHandler";

const { listeners, setHandlesBack } = vi.hoisted(() => ({
    listeners: new Set<() => void>(),
    setHandlesBack: vi.fn(async (_params: { handles: boolean }) => {}),
}));
vi.mock("./backend", () => ({
    backend: () => ({
        methods: { setHandlesBack },
        on: (_event: string, listener: () => void) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    }),
}));

// Tells React that act() wraps each update here, as in a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// What Back closed, in order.
let closed: string[];
let root: Root;

/** Something that Back closes, named for the test. */
const Closable: FunctionComponent<{ name: string; layer: BackLayer }> = ({ name, layer }) => {
    useBackHandler(layer, true, () => closed.push(name));
    return null;
};

/** Shows the things in this order, so that each registers after the one before it, and leaves out the closed ones. */
function show(things: [name: string, layer: BackLayer][]) {
    act(() =>
        root.render(
            things
                .filter(([name]) => !closed.includes(name))
                .map(([name, layer]) => <Closable key={name} name={name} layer={layer} />)
        )
    );
}

/** Presses Back until nothing is left to close, and gives the names in the order in which they closed. */
function pressBackUntilNothingCloses(things: [name: string, layer: BackLayer][]): string[] {
    show(things);
    while (listeners.size > 0) {
        act(() => listeners.forEach((listener) => listener()));
        show(things);
    }
    return closed;
}

beforeEach(() => {
    closed = [];
    setHandlesBack.mockClear();
    root = createRoot(document.createElement("div"));
});

afterEach(() => act(() => root.unmount()));

test("Back closes a book before the shelf under it, also when the shelf registers after the book", () => {
    expect(pressBackUntilNothingCloses([["book", "book"], ["shelf", "shelf"]])).toEqual(["book", "shelf"]);
});

test("Back closes each layer before the one that it covers, whatever the order in which they became active", () => {
    expect(
        pressBackUntilNothingCloses([
            ["dialog", "dialog"],
            ["shelf", "shelf"],
            ["book", "book"],
            ["selection", "selection"],
            ["drawer", "drawer"],
        ])
    ).toEqual(["dialog", "book", "drawer", "selection", "shelf"]);
});

test("of two dialogs, Back closes the newer one first", () => {
    expect(pressBackUntilNothingCloses([["older", "dialog"], ["newer", "dialog"]])).toEqual(["newer", "older"]);
});

test("the host hears that the page handles Back from the first thing that Back closes until the last has closed", () => {
    show([["shelf", "shelf"], ["book", "book"]]);
    expect(setHandlesBack.mock.calls).toEqual([[{ handles: true }]]);

    closed.push("book");
    show([["shelf", "shelf"]]);
    expect(setHandlesBack.mock.calls).toEqual([[{ handles: true }]]);

    closed.push("shelf");
    show([]);
    expect(setHandlesBack.mock.calls).toEqual([[{ handles: true }], [{ handles: false }]]);
});
