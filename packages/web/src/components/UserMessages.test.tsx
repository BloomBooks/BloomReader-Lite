import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { dismissUserMessage, showMessage, showProblem, SNACKBAR_MS, userMessages } from "../api/userMessages";
import { englishMessages } from "../l10n/messages";
import { UserMessages } from "./UserMessages";

const { listeners, setHandlesBack } = vi.hoisted(() => ({
    listeners: new Map<string, (params: unknown) => void>(),
    setHandlesBack: vi.fn(async (_params: { handles: boolean }) => {}),
}));
vi.mock("../api/backend", () => ({
    backend: () => ({
        methods: { setHandlesBack },
        on: (event: string, listener: (params: unknown) => void) => {
            listeners.set(event, listener);
            return () => listeners.delete(event);
        },
    }),
}));

// Tells React that act() wraps each update here, as in a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
    vi.useFakeTimers();
    listeners.clear();
    setHandlesBack.mockClear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
        root.render(
            <IntlProvider locale="en" messages={englishMessages}>
                <UserMessages />
            </IntlProvider>
        )
    );
});

afterEach(() => {
    act(() => userMessages().forEach(dismissUserMessage));
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
});

const snackbarText = () => document.querySelector(".MuiSnackbarContent-message")?.textContent;
const dialog = () => document.querySelector<HTMLElement>(".MuiDialog-paper");
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

test("a message shows in a snackbar for as long as an Android toast, and the next one shows after it", () => {
    act(() => {
        showMessage("Unable to open book");
        showMessage("No lost books found.");
    });
    expect(snackbarText()).toBe("Unable to open book");
    pass(SNACKBAR_MS - 100);
    expect(snackbarText()).toBe("Unable to open book");
    pass(200);
    expect(snackbarText()).toBe("No lost books found.");
    pass(SNACKBAR_MS + 100);
    expect(userMessages()).toEqual([]);
});

test("a message from the backend shows in a snackbar", () => {
    act(() => listeners.get("showMessage")!({ text: "Device Metadata Loaded" }));
    expect(snackbarText()).toBe("Device Metadata Loaded");
});

test("a touch elsewhere does not take a snackbar away", () => {
    act(() => showMessage("Unable to open book"));
    act(() => document.body.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(snackbarText()).toBe("Unable to open book");
});

test("a problem shows in a dialog with its title until OK, then the next problem shows", () => {
    act(() => {
        showProblem("Bloom Reader was not able to read the book Spider.bloompub.", "Failed to import book.");
        showProblem("Not enough space on the device for all the books in this bundle.");
    });
    expect(dialog()?.querySelector("h2")?.textContent).toBe("Failed to import book.");
    expect(dialog()?.textContent).toContain("Spider.bloompub");
    // Long after a snackbar would have gone, the dialog stays.
    pass(SNACKBAR_MS * 5);
    expect(dialog()?.textContent).toContain("Spider.bloompub");

    act(() => [...dialog()!.querySelectorAll("button")].find((b) => b.textContent === "OK")!.click());
    expect(userMessages().map((m) => m.text)).toEqual([
        "Not enough space on the device for all the books in this bundle.",
    ]);
    pass(1000);
    // A dialog with no title has no heading.
    expect(dialog()?.querySelector("h2")).toBeNull();
    expect(dialog()?.textContent).toContain("Not enough space");
});

test("a snackbar shows while a dialog does", () => {
    act(() => {
        showProblem("Please send a book from Bloom Editor and then choose this command again");
        showMessage("No lost books found.");
    });
    expect(dialog()).not.toBeNull();
    expect(snackbarText()).toBe("No lost books found.");
});

test("Android's Back button closes the dialog", () => {
    act(() => showProblem("Not enough space on the device for all the books in this bundle."));
    expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: true });
    act(() => listeners.get("backPressed")!({}));
    expect(userMessages()).toEqual([]);
    expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: false });
});
