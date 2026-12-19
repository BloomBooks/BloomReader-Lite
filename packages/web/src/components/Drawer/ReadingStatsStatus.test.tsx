import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { englishMessages } from "../../l10n/messages";
import { ReadingStatsStatus } from "./ReadingStatsStatus";

// How long the line waits before it tries again (RETRY_MS in ReadingStatsStatus.tsx).
const RETRY_MS = 5000;

const { sendReadingStats } = vi.hoisted(() => ({
    sendReadingStats: vi.fn(async (): Promise<{ allSent: boolean }> => ({ allSent: true })),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({ methods: { sendReadingStats } }),
}));

// Tells React that act() wraps each update here, as in a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    vi.useFakeTimers();
    sendReadingStats.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
});

const render = () =>
    act(async () =>
        root.render(
            <IntlProvider locale="en" messages={englishMessages}>
                <ReadingStatsStatus />
            </IntlProvider>
        )
    );
const text = () => container.textContent;

test("says it is attempting to send the reading stats, then that all were sent", async () => {
    let answer!: (result: { allSent: boolean }) => void;
    sendReadingStats.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await render();
    expect(text()).toBe("Attempting to send reading stats...");

    await act(async () => answer({ allSent: true }));
    expect(text()).toBe("✓ All reading stats sent.");
    expect(sendReadingStats).toHaveBeenCalledOnce();
});

test("while the stats cannot be sent, it keeps attempting, and tries again every few seconds", async () => {
    sendReadingStats.mockResolvedValueOnce({ allSent: false }).mockResolvedValueOnce({ allSent: true });
    await render();
    expect(text()).toBe("Attempting to send reading stats...");
    expect(sendReadingStats).toHaveBeenCalledOnce();

    await act(async () => vi.advanceTimersByTime(RETRY_MS));
    expect(sendReadingStats).toHaveBeenCalledTimes(2);
    expect(text()).toBe("✓ All reading stats sent.");
});

test("stops trying when the drawer closes", async () => {
    sendReadingStats.mockResolvedValue({ allSent: false });
    await render();
    act(() => root.unmount());
    await act(async () => vi.advanceTimersByTime(RETRY_MS * 3));
    expect(sendReadingStats).toHaveBeenCalledOnce();
    root = createRoot(container);
});

test("says that it could not check when the backend fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    sendReadingStats.mockRejectedValueOnce(new Error("timeout"));
    await render();
    expect(text()).toBe("Failed to check if stats were sent.");
    warn.mockRestore();
});
