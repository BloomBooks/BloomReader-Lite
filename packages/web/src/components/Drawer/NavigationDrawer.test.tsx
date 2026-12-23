import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { androidAppVersion } from "../../api/androidAppVersion";
import aboutBloom from "../../about/about_bloom.txt?raw";
import aboutReader from "../../about/about_reader.txt?raw";
import aboutSil from "../../about/about_sil.txt?raw";
import releaseNotes from "../../about/release_notes.txt?raw";
import { englishMessages } from "../../l10n/messages";
import { AppBarWithDrawer } from "./AppBarWithDrawer.testHarness";
import { formatVersionText } from "./versionText";

const { listeners, setHandlesBack, getAppVersion, openExternally, getStatsId } = vi.hoisted(() => ({
    listeners: new Map<string, Set<(params: unknown) => void>>(),
    getStatsId: async () => ({ statsId: null }),
    setHandlesBack: vi.fn(async (_params: { handles: boolean }) => {}),
    getAppVersion: vi.fn(async () => androidAppVersion("3.4.0")),
    openExternally: vi.fn(async (_params: { url: string }) => {}),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            setHandlesBack,
            getAppVersion,
            openExternally,
            sendReadingStats: async () => ({ allSent: true }),
            getStatsId,
        },
        on: (event: string, listener: (params: unknown) => void) => {
            const set = listeners.get(event) ?? new Set();
            listeners.set(event, set.add(listener));
            return () => set.delete(listener);
        },
    }),
}));

// Tells React that act() wraps each update here, as in a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;

const onOpenFile = vi.fn();
let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
    listeners.clear();
    setHandlesBack.mockClear();
    getAppVersion.mockClear();
    openExternally.mockClear();
    onOpenFile.mockClear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
        root.render(
            <IntlProvider locale="en" messages={englishMessages}>
                <AppBarWithDrawer onOpenFile={onOpenFile} />
            </IntlProvider>
        )
    );
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

const drawer = () => document.querySelector<HTMLElement>(".MuiDrawer-paper")!;
// While it closes, the drawer is still in the page, hidden.
const drawerOpen = () => {
    const modal = document.querySelector(".MuiDrawer-root");
    return modal !== null && !modal.classList.contains("MuiModal-hidden");
};
// The drawer's paper has the role "dialog" too.
const dialog = () => document.querySelector<HTMLElement>(".MuiDialog-paper");
const item = (label: string) =>
    [...document.querySelectorAll<HTMLElement>(".MuiListItemButton-root")].find(
        (b) => b.textContent === label
    );

/** Waits for MUI's transitions, which take real time, until the condition holds. */
async function until(condition: () => boolean) {
    for (let i = 0; i < 100 && !condition(); i++)
        await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(condition()).toBe(true);
}

async function openDrawer() {
    await act(async () =>
        document
            .querySelector<HTMLElement>('button[aria-label="Open navigation drawer"]')!
            .click()
    );
    await until(drawerOpen);
}

describe("the backend's features", () => {
    const gated = [
        ["receiveOverWifi", "Receive books via WiFi"],
        ["receiveOverUsb", "Receive books via USB"],
        ["shareApp", "Share Bloom Reader app"],
        ["findLostBooks", "Find lost books"],
        ["emailErrorLog", "Email error log"],
    ] as const;
    const readingStatsLine = () => drawer().textContent?.includes("reading stats");

    test("with every feature, as on Android, every item and the reading stats line show", async () => {
        await openDrawer();
        await until(() => item("Find lost books") !== undefined);
        gated.forEach(([, label]) => expect(item(label)).toBeDefined());
        expect(readingStatsLine()).toBe(true);
    });

    test.each(gated)("without %s, its item %s is left out, and the rest show", async (feature, label) => {
        const all = androidAppVersion("3.4.0");
        getAppVersion.mockResolvedValueOnce({ ...all, features: all.features.filter((f) => f !== feature) });
        await openDrawer();
        await until(() => item("Open BloomPUB file") !== undefined && readingStatsLine() === true);
        expect(item(label)).toBeUndefined();
        gated.filter(([f]) => f !== feature).forEach(([, other]) => expect(item(other)).toBeDefined());
    });

    test("with no features, only the items that every backend has show, without the reading stats line", async () => {
        getAppVersion.mockResolvedValueOnce({ version: "3.4.0", features: [] });
        await openDrawer();
        await until(() => drawer().textContent?.includes("3.4.0") === true);
        gated.forEach(([, label]) => expect(item(label)).toBeUndefined());
        expect(item("Open BloomPUB file")).toBeDefined();
        expect(item("About Bloom Reader")).toBeDefined();
        expect(readingStatsLine()).toBe(false);
    });
});

describe("opening and closing", () => {
    test("the menu button opens the drawer and tells the backend", async () => {
        expect(drawerOpen()).toBe(false);
        await openDrawer();
        expect(setHandlesBack.mock.calls).toEqual([[{ handles: true }]]);
    });

    test("a tap outside the drawer closes it", async () => {
        await openDrawer();
        await act(async () =>
            document.querySelector<HTMLElement>(".MuiBackdrop-root")!.click()
        );
        await until(() => !drawerOpen());
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: false });
    });

    test("Android's Back button closes the drawer", async () => {
        await openDrawer();
        await act(async () =>
            listeners.get("backPressed")?.forEach((listener) => listener({}))
        );
        await until(() => !drawerOpen());
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: false });
    });

    test("the app's version is asked for once, when the drawer first opens", async () => {
        expect(getAppVersion).not.toHaveBeenCalled();
        await openDrawer();
        await act(async () =>
            listeners.get("backPressed")?.forEach((listener) => listener({}))
        );
        await until(() => !drawerOpen());
        await openDrawer();
        expect(getAppVersion).toHaveBeenCalledOnce();
    });

    test.each([
        ["ltr", "Left"],
        ["rtl", "Right"],
    ])("in a %s UI language the drawer is at the start edge, the %s", async (dir, edge) => {
        act(() => root.unmount());
        document.documentElement.dir = dir;
        try {
            root = createRoot(container);
            await act(async () =>
                root.render(
                    <IntlProvider locale="en" messages={englishMessages}>
                        <AppBarWithDrawer onOpenFile={onOpenFile} />
                    </IntlProvider>
                )
            );
            await openDrawer();
            expect(document.querySelector(".MuiDrawer-root")!.classList).toContain(
                `MuiDrawer-anchor${edge}`
            );
        } finally {
            document.documentElement.dir = "";
        }
    });

    test("only an open drawer listens for Back", async () => {
        expect(listeners.get("backPressed")?.size ?? 0).toBe(0);
        await openDrawer();
        expect(listeners.get("backPressed")?.size).toBe(1);
    });
});

describe("items", () => {
    const appVersionText = () =>
        formatVersionText("3.4.0", new Date(__BUILD_DATE__), "en");

    test.each([
        ["Release Notes", releaseNotes],
        ["About Bloom Reader", `${appVersionText()}\n\n${aboutReader}`],
        ["About Bloom", aboutBloom],
        ["About SIL", aboutSil],
    ])("%s closes the drawer and shows its text in a dialog", async (label, text) => {
        await openDrawer();
        await act(async () => item(label)!.click());
        await until(() => !drawerOpen());
        await until(() => dialog()?.textContent?.includes(text) ?? false);
        expect(dialog()!.querySelector("h2")!.textContent).toBe(label);
        // So that Back closes the dialog.
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: true });

        await act(async () =>
            [...dialog()!.querySelectorAll("button")]
                .find((b) => b.textContent === "OK")!
                .click()
        );
        await until(() => dialog() === null);
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: false });
    });

    test("Android's Back button closes the dialog that an item opened", async () => {
        await openDrawer();
        await act(async () => item("About Bloom")!.click());
        await until(() => !drawerOpen() && dialog() !== null);
        await act(async () =>
            listeners.get("backPressed")?.forEach((listener) => listener({}))
        );
        await until(() => dialog() === null);
        // The drawer stays closed: Back closed only the dialog.
        expect(drawerOpen()).toBe(false);
        expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: false });
    });

    test.each(["Open BloomPUB file", "Open BloomBundle file"])(
        "%s closes the drawer and shows the file picker",
        async (label) => {
            await openDrawer();
            await act(async () => item(label)!.click());
            expect(onOpenFile).toHaveBeenCalledOnce();
            await until(() => !drawerOpen());
            expect(dialog()).toBeNull();
        }
    );

    test("a link in a dialog opens outside the app", async () => {
        await openDrawer();
        await act(async () => item("About SIL")!.click());
        await until(() => dialog() !== null);
        const link = [...dialog()!.querySelectorAll("a")].find(
            (a) => a.textContent === "sil.org"
        )!;
        const click = new MouseEvent("click", { bubbles: true, cancelable: true });
        await act(async () => link.dispatchEvent(click));
        expect(click.defaultPrevented).toBe(true);
        expect(openExternally.mock.calls).toEqual([[{ url: "http://sil.org" }]]);
    });
});

describe("header", () => {
    test("shows the app's version from the backend, the build date and Bloom Player's version", async () => {
        await openDrawer();
        await until(() =>
            drawer().textContent!.includes(
                formatVersionText("3.4.0", new Date(__BUILD_DATE__), "en")
            )
        );
        expect(drawer().textContent).toContain(
            `Bloom Player ${__BLOOM_PLAYER_VERSION__}`
        );
    });

    test("shows Bloom Reader when the backend cannot say the version", async () => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        getAppVersion.mockRejectedValueOnce(new Error("no version"));
        await openDrawer();
        await act(async () => {});
        expect(drawer().textContent).toMatch(/^Bloom Reader/);
        expect(getAppVersion).toHaveBeenCalledOnce();
    });

    test("bloomlibrary.org opens in the device's browser and closes the drawer", async () => {
        await openDrawer();
        const link = [...drawer().querySelectorAll("a")].find(
            (a) => a.textContent === "bloomlibrary.org"
        )!;
        await act(async () => link.click());
        expect(openExternally.mock.calls).toEqual([
            [{ url: "https://bloomlibrary.org" }],
        ]);
        await until(() => !drawerOpen());
    });
});
