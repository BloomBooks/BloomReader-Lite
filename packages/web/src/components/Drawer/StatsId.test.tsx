import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { androidAppVersion } from "../../api/androidAppVersion";
import { englishMessages } from "../../l10n/messages";
import { AppBarWithDrawer } from "./AppBarWithDrawer.testHarness";

type StatsId = { project: string; device: string };

const { getAppVersion, getStatsId, setStatsId } = vi.hoisted(() => ({
    getAppVersion: vi.fn(),
    getStatsId: vi.fn(async (): Promise<{ statsId: StatsId | null }> => ({ statsId: null })),
    setStatsId: vi.fn(async (_params: StatsId) => {}),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            setHandlesBack: async () => {},
            getAppVersion,
            sendReadingStats: async () => ({ allSent: true }),
            getStatsId,
            setStatsId,
        },
        on: () => () => {},
    }),
}));

// Tells React that act() wraps each update here, as in a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
    getAppVersion.mockReset().mockResolvedValue(androidAppVersion("3.4.0"));
    getStatsId.mockReset().mockResolvedValue({ statsId: null });
    setStatsId.mockClear();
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

const drawerOpen = () => {
    const modal = document.querySelector(".MuiDrawer-root");
    return modal !== null && !modal.classList.contains("MuiModal-hidden");
};
const dialog = () => document.querySelector<HTMLElement>(".MuiDialog-paper");
const lines = () => [...document.querySelectorAll<HTMLElement>(".MuiDrawer-paper .MuiListItemButton-root")].slice(-2);

/** Waits for MUI's transitions, which take real time, until the condition holds. */
async function until(condition: () => boolean) {
    for (let i = 0; i < 100 && !condition(); i++) await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(condition()).toBe(true);
}

async function openDrawer() {
    await act(async () =>
        document.querySelector<HTMLElement>('button[aria-label="Open navigation drawer"]')!.click()
    );
    await until(drawerOpen);
}

const click = (element: HTMLElement) => act(async () => element.click());

async function type(label: string, value: string) {
    const input = dialog()!.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    // React tracks an input's value, so the change goes through the prototype's setter.
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
        setValue.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
}

const button = (label: string) => [...dialog()!.querySelectorAll("button")].find((b) => b.textContent === label)!;

test("the drawer's last line is the Stats ID, as in the existing Bloom Reader", async () => {
    getStatsId.mockResolvedValue({ statsId: { project: "Ghana", device: "tab-7" } });
    await openDrawer();
    await until(() => lines()[1].textContent === "Stats ID: tab-7 (Ghana)");
});

test("without a Stats ID, the last line is blank", async () => {
    await openDrawer();
    expect(lines()[0].textContent).toBe("✓ All reading stats sent.");
    expect(lines()[1].textContent?.trim()).toBe("");
});

test("a backend that sends no analytics, as on iOS, gets neither the reading stats line nor the Stats ID line", async () => {
    getAppVersion.mockResolvedValue({ version: "3.4.0", features: [] });
    getStatsId.mockResolvedValue({ statsId: { project: "Ghana", device: "tab-7" } });
    await openDrawer();
    await until(() => document.querySelector(".MuiDrawer-paper")!.textContent!.includes("About SIL"));
    const text = document.querySelector(".MuiDrawer-paper")!.textContent;
    expect(text).not.toContain("reading stats");
    expect(text).not.toContain("Stats ID");
    expect(getStatsId).not.toHaveBeenCalled();
});

test.each([0, 1])(
    "two taps on the analytics lines do nothing, and the third, on either (first on line %s), opens the Stats ID dialog and closes the drawer",
    async (first) => {
        await openDrawer();
        await click(lines()[first]);
        await click(lines()[1 - first]);
        expect(drawerOpen()).toBe(true);
        expect(dialog()).toBeNull();

        await click(lines()[first]);
        await until(() => !drawerOpen());
        expect(dialog()!.textContent).toContain(
            "Enter project and device ID to record stats specific to this device"
        );
    }
);

test("the count of taps starts again when the drawer closes", async () => {
    await openDrawer();
    await click(lines()[0]);
    await click(lines()[0]);
    await act(async () => document.querySelector<HTMLElement>(".MuiBackdrop-root")!.click());
    await until(() => !drawerOpen());

    await openDrawer();
    await click(lines()[0]);
    expect(dialog()).toBeNull();
});

async function openDialog() {
    await openDrawer();
    for (let i = 0; i < 3; i++) await click(lines()[0]);
    await until(() => dialog() !== null);
}

test("the dialog shows the stored Stats ID, and Save stores what was typed, trimmed", async () => {
    getStatsId.mockResolvedValue({ statsId: { project: "Ghana", device: "tab-7" } });
    await openDialog();
    await until(() => dialog()!.querySelector<HTMLInputElement>('input[aria-label="project"]')!.value === "Ghana");
    expect(dialog()!.querySelector<HTMLInputElement>('input[aria-label="device ID"]')!.value).toBe("tab-7");

    await type("device ID", "  tab-8 ");
    await click(button("Save"));
    expect(setStatsId.mock.calls).toEqual([[{ project: "Ghana", device: "tab-8" }]]);
    await until(() => dialog() === null);
});

test("Save needs both fields, and says which are missing, as the existing Bloom Reader does", async () => {
    await openDialog();
    await type("project", "   ");
    await click(button("Save"));
    expect(dialog()!.textContent).toContain("project is required");
    expect(dialog()!.textContent).toContain("device ID is required");

    await type("project", "Ghana");
    await click(button("Save"));
    expect(dialog()!.textContent).not.toContain("project is required");
    expect(dialog()!.textContent).toContain("device ID is required");
    expect(setStatsId).not.toHaveBeenCalled();
});

test("Cancel closes the dialog without storing anything", async () => {
    await openDialog();
    await type("project", "Ghana");
    await type("device ID", "tab-7");
    await click(button("Cancel"));
    await until(() => dialog() === null);
    expect(setStatsId).not.toHaveBeenCalled();
});
