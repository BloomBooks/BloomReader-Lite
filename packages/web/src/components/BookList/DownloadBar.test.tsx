import type {
    BackendEventName,
    Downloads,
} from "bloom-reader-shared/dist/bridge/contract";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { englishMessages } from "../../l10n/messages";
import { DownloadBar } from "./DownloadBar";

const { listeners, cancelDownloads, getDownloads } = vi.hoisted(() => ({
    listeners: new Map<string, (params: unknown) => void>(),
    cancelDownloads: vi.fn(async () => {}),
    getDownloads: vi.fn(),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: { cancelDownloads, getDownloads },
        on: (event: string, listener: (params: unknown) => void) => {
            listeners.set(event, listener);
            return () => listeners.delete(event);
        },
    }),
}));

// Tells React that act() wraps each update here, as in a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    listeners.clear();
    cancelDownloads.mockClear();
    getDownloads.mockResolvedValue({ titles: [], progress: 0 });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

async function showBar() {
    await act(async () =>
        root.render(
            <IntlProvider locale="en" messages={englishMessages}>
                <DownloadBar />
            </IntlProvider>
        )
    );
}

function send(event: BackendEventName, downloads: Downloads) {
    act(() => listeners.get(event)!({ downloads }));
}

const progressBar = () => container.querySelector('[role="progressbar"]');

test("with no download running, there is no bar", async () => {
    await showBar();
    expect(container.innerHTML).toBe("");
});

test("one download shows its title and its progress in whole percents", async () => {
    await showBar();
    send("downloadProgress", { titles: ["Spider Book"], progress: 0.426 });
    expect(container.textContent).toContain("Downloading Spider Book");
    expect(progressBar()?.getAttribute("aria-valuenow")).toBe("42");
});

test("several downloads show one bar for them all", async () => {
    await showBar();
    send("downloadProgress", { titles: ["Spider", "Moon"], progress: 0.5 });
    expect(container.textContent).toContain("Downloading books");
    expect(container.textContent).not.toContain("Spider");
    expect(progressBar()?.getAttribute("aria-valuenow")).toBe("50");
});

test.each(["downloadDone", "downloadFailed", "downloadCancelled"] as const)(
    "the bar goes when %s leaves no download running",
    async (event) => {
        await showBar();
        send("downloadProgress", { titles: ["Spider"], progress: 0.3 });
        send(event, { titles: [], progress: 0 });
        expect(container.innerHTML).toBe("");
    }
);

test("a bar that appears while a download runs shows it at once", async () => {
    getDownloads.mockResolvedValue({ titles: ["Spider"], progress: 0.5 });
    await showBar();
    expect(container.textContent).toContain("Downloading Spider");
});

test("an answer to the bar's question that comes after a download event does not bring back what that event replaced", async () => {
    let answer!: (downloads: Downloads) => void;
    getDownloads.mockReturnValue(
        new Promise<Downloads>((resolve) => (answer = resolve))
    );
    await showBar();
    send("downloadDone", { titles: [], progress: 0 });
    await act(async () => answer({ titles: ["Spider"], progress: 0.9 }));
    expect(container.innerHTML).toBe("");
});

test("Cancel asks the backend to cancel the downloads", async () => {
    await showBar();
    send("downloadProgress", { titles: ["Spider"], progress: 0.1 });
    const cancel = [...container.querySelectorAll("button")].find(
        (button) => button.textContent === "Cancel"
    );
    act(() => cancel?.click());
    expect(cancelDownloads).toHaveBeenCalledOnce();
});
