import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { androidAppVersion } from "../../api/appVersion.testFixture";
import { englishMessages } from "../../l10n/messages";
import { AppBarWithDrawer } from "./AppBarWithDrawer.testHarness";

const { listeners, setHandlesBack, getAppVersion, shareApp, shareText, showMessage, showProblem } = vi.hoisted(() => ({
    listeners: new Map<string, Set<(params: unknown) => void>>(),
    setHandlesBack: vi.fn(async (_params: { handles: boolean }) => {}),
    getAppVersion: vi.fn(async () => androidAppVersion("3.4.0")),
    shareApp: vi.fn(async (_params: { dialogTitle: string }) => {}),
    shareText: vi.fn(async (_params: unknown) => {}),
    showMessage: vi.fn((_text: string) => {}),
    showProblem: vi.fn((_text: string, _title?: string) => {}),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            setHandlesBack,
            getAppVersion,
            sendReadingStats: async () => ({ allSent: true }),
            getStatsId: async () => ({ statsId: null }),
            showsLocationCheck: async () => ({ shown: false }),
            shareApp,
            shareText,
        },
        on: (event: string, listener: (params: unknown) => void) => {
            const set = listeners.get(event) ?? new Set();
            listeners.set(event, set.add(listener));
            return () => set.delete(listener);
        },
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
    listeners.clear();
    [setHandlesBack, shareApp, shareText, showMessage, showProblem].forEach((fn) => fn.mockClear());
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

const dialog = () => document.querySelector<HTMLElement>(".MuiDialog-paper");
const button = (text: string) =>
    [...(dialog()?.querySelectorAll<HTMLElement>("button") ?? [])].find(
        (b) => b.textContent === text
    );

/** Waits for MUI's transitions, which take real time, until the condition holds. */
async function until(condition: () => boolean) {
    for (let i = 0; i < 100 && !condition(); i++)
        await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(condition()).toBe(true);
}

/** Opens the drawer and chooses "Share Bloom Reader app". */
async function openShareDialog() {
    await act(async () =>
        document
            .querySelector<HTMLElement>('button[aria-label="Open navigation drawer"]')!
            .click()
    );
    const item = () =>
        [...document.querySelectorAll<HTMLElement>(".MuiListItemButton-root")].find(
            (b) => b.textContent === "Share Bloom Reader app"
        );
    await until(() => item() !== undefined);
    await act(async () => item()!.click());
    await until(() => button("Share") !== undefined);
}

test("Share Bloom Reader app shows the dialog with Share, the store link and Cancel, and Back closes it", async () => {
    await openShareDialog();
    expect(dialog()!.textContent).toContain("Share this Bloom Reader app with a friend!");
    expect(button("Share the link to get Bloom Reader on Google Play")).toBeDefined();
    // So that Back closes the dialog.
    expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: true });
    await act(async () => listeners.get("backPressed")?.forEach((listener) => listener({})));
    await until(() => dialog() === null);
    expect(shareApp).not.toHaveBeenCalled();
    expect(shareText).not.toHaveBeenCalled();
});

test("Share closes the dialog and shares the app's APK", async () => {
    await openShareDialog();
    await act(async () => button("Share")!.click());
    await until(() => dialog() === null);
    expect(shareApp.mock.calls).toEqual([[{ dialogTitle: "Share App via" }]]);
    expect(showMessage).not.toHaveBeenCalled();
});

test("Share shows the existing Bloom Reader's message when the APK cannot be shared", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    shareApp.mockRejectedValueOnce(new Error("no APK"));
    await openShareDialog();
    await act(async () => button("Share")!.click());
    await until(() => showMessage.mock.calls.length > 0);
    expect(showMessage.mock.calls).toEqual([["Failed to share app file."]]);
});

test("the link closes the dialog and shares the existing Bloom Reader's text with the store page that the backend gives", async () => {
    await openShareDialog();
    await act(async () => button("Share the link to get Bloom Reader on Google Play")!.click());
    await until(() => dialog() === null);
    expect(shareText.mock.calls).toEqual([
        [
            {
                text:
                    "\nRead Bloom books with the Bloom Reader app:\n\n" +
                    "https://play.google.com/store/apps/details?id=org.sil.bloom.reader \n\n",
                subject: "Bloom Reader",
                dialogTitle: "Share Link via",
            },
        ],
    ]);
});

test("Cancel closes the dialog and shares nothing", async () => {
    await openShareDialog();
    await act(async () => button("Cancel")!.click());
    await until(() => dialog() === null);
    expect(shareApp).not.toHaveBeenCalled();
    expect(shareText).not.toHaveBeenCalled();
});

test("without a store page from the backend, the dialog has Share but no link", async () => {
    getAppVersion.mockResolvedValueOnce({ ...androidAppVersion("3.4.0"), storeUrl: undefined });
    await openShareDialog();
    expect(button("Share")).toBeDefined();
    expect(button("Share the link to get Bloom Reader on Google Play")).toBeUndefined();
    expect(dialog()!.textContent).not.toContain("or");
});
