import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { androidAppVersion } from "../../api/appVersion.testFixture";
import { englishMessages } from "../../l10n/messages";
import { AppBarWithDrawer } from "./AppBarWithDrawer.testHarness";

const { emailErrorLog, showMessage, showProblem } = vi.hoisted(() => ({
    emailErrorLog: vi.fn(async () => {}),
    showMessage: vi.fn((_text: string) => {}),
    showProblem: vi.fn((_text: string, _title?: string) => {}),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            getAppVersion: async () => androidAppVersion("3.4.0"),
            sendReadingStats: async () => ({ allSent: true }),
            getStatsId: async () => ({ statsId: null }),
            showsLocationCheck: async () => ({ shown: false }),
            setHandlesBack: async () => {},
            emailErrorLog,
        },
        on: () => () => {},
    }),
}));
vi.mock("../../api/userMessages", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    showMessage,
    showProblem,
}));

// Tells React that act() wraps each update here, as in a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
    [emailErrorLog, showMessage, showProblem].forEach((fn) => fn.mockClear());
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
    expect(showMessage).not.toHaveBeenCalled();
});

test("Email error log says so when the log cannot be emailed", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    emailErrorLog.mockRejectedValueOnce(new Error("no email app"));
    await chooseEmailErrorLog();
    await until(() => showMessage.mock.calls.length > 0);
    expect(showMessage.mock.calls).toEqual([["Could not email the error log."]]);
});
