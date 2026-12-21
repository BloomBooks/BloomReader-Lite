import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { androidAppVersion } from "../../api/appVersion.testFixture";
import { englishMessages } from "../../l10n/messages";
import { AppBarWithDrawer } from "./AppBarWithDrawer.testHarness";

const { showsLocationCheck, checkLocationAnalytics } = vi.hoisted(() => ({
    showsLocationCheck: vi.fn(async () => ({ shown: true })),
    checkLocationAnalytics: vi.fn(async () => {}),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            setHandlesBack: async () => {},
            getAppVersion: async () => androidAppVersion("3.4.0"),
            sendReadingStats: async () => ({ allSent: true }),
            getStatsId: async () => ({ statsId: null }),
            showsLocationCheck,
            checkLocationAnalytics,
        },
        on: () => () => {},
    }),
}));

// Tells React that act() wraps each update here, as in a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

async function openDrawer(shown: boolean) {
    showsLocationCheck.mockResolvedValue({ shown });
    checkLocationAnalytics.mockClear();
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
    await act(async () =>
        document.querySelector<HTMLElement>('button[aria-label="Open navigation drawer"]')!.click()
    );
    await until(drawerOpen);
}

afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

const drawerOpen = () => {
    const modal = document.querySelector(".MuiDrawer-root");
    return modal !== null && !modal.classList.contains("MuiModal-hidden");
};
const labels = () =>
    [...document.querySelectorAll<HTMLElement>(".MuiDrawer-paper .MuiListItemButton-root")].map((b) => b.textContent);

/** Waits for MUI's transitions, which take real time, until the condition holds. */
async function until(condition: () => boolean) {
    for (let i = 0; i < 100 && !condition(); i++) await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(condition()).toBe(true);
}

test("in a build that has it, Check Location Analytics follows Find lost books, and asks the backend to check", async () => {
    await openDrawer(true);
    await until(() => labels().includes("Check Location Analytics"));
    expect(labels()[labels().indexOf("Find lost books") + 1]).toBe("Check Location Analytics");

    const item = [...document.querySelectorAll<HTMLElement>(".MuiListItemButton-root")].find(
        (b) => b.textContent === "Check Location Analytics"
    )!;
    await act(async () => item.click());
    expect(checkLocationAnalytics).toHaveBeenCalledOnce();
    await until(() => !drawerOpen());
});

test("in other builds the drawer has no such item", async () => {
    await openDrawer(false);
    expect(showsLocationCheck).toHaveBeenCalled();
    expect(labels()).toContain("Find lost books");
    expect(labels()).not.toContain("Check Location Analytics");
});
