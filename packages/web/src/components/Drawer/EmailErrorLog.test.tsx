import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { englishMessages } from "../../l10n/messages";
import { AppBarWithDrawer } from "./AppBarWithDrawer.testHarness";

const { emailErrorLog, showToast } = vi.hoisted(() => ({
    emailErrorLog: vi.fn(async () => {}),
    showToast: vi.fn(async (_params: { message: string }) => {}),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            getAppVersion: async () => ({ version: "3.4.0" }),
            sendReadingStats: async () => ({ allSent: true }),
            getStatsId: async () => ({ statsId: null }),
            showsLocationCheck: async () => ({ shown: false }),
            setHandlesBack: async () => {},
            emailErrorLog,
            showToast,
        },
        on: () => () => {},
    }),
}));

// Tells React that act() wraps each update here, as in a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
    [emailErrorLog, showToast].forEach((fn) => fn.mockClear());
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
        root.render(
            <IntlProvider locale="en" messages={englishMessages}>
                <AppBarWithDrawer />
            </IntlProvider>
        )
    );
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

/** Waits for MUI's transitions, which take real time, until the condition holds. */
async function until(condition: () => boolean) {
    for (let i = 0; i < 100 && !condition(); i++)
        await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(condition()).toBe(true);
}

/** Opens the drawer and chooses "Email error log". */
async function chooseEmailErrorLog() {
    await act(async () =>
        document.querySelector<HTMLElement>('button[aria-label="Open navigation drawer"]')!.click()
    );
    const item = () =>
        [...document.querySelectorAll<HTMLElement>(".MuiListItemButton-root")].find(
            (b) => b.textContent === "Email error log"
        );
    await until(() => item() !== undefined);
    await act(async () => item()!.click());
}

test("Email error log asks the backend to email the log, and closes the drawer", async () => {
    await chooseEmailErrorLog();
    await until(() => document.querySelector(".MuiDrawer-paper") === null);
    expect(emailErrorLog).toHaveBeenCalledOnce();
    expect(showToast).not.toHaveBeenCalled();
});

test("Email error log says so when the log cannot be emailed", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    emailErrorLog.mockRejectedValueOnce(new Error("no email app"));
    await chooseEmailErrorLog();
    await until(() => showToast.mock.calls.length > 0);
    expect(showToast.mock.calls).toEqual([[{ message: "Could not email the error log." }]]);
});
