import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import aboutBloom from "../../about/about_bloom.txt?raw";
import aboutReader from "../../about/about_reader.txt?raw";
import aboutSil from "../../about/about_sil.txt?raw";
import releaseNotes from "../../about/release_notes.txt?raw";
import { englishMessages } from "../../l10n/messages";
import { BloomReaderAppBar } from "../BookList/AppBar";
import { formatVersionText } from "./versionText";

const { listeners, setDrawerOpen, getAppVersion, openExternally } = vi.hoisted(() => ({
    listeners: new Map<string, Set<(params: unknown) => void>>(),
    setDrawerOpen: vi.fn(async (_params: { open: boolean }) => {}),
    getAppVersion: vi.fn(async () => ({ version: "3.4.0" })),
    openExternally: vi.fn(async (_params: { url: string }) => {}),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: { setDrawerOpen, getAppVersion, openExternally },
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
    setDrawerOpen.mockClear();
    getAppVersion.mockClear();
    openExternally.mockClear();
    onOpenFile.mockClear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
        root.render(
            <IntlProvider locale="en" messages={englishMessages}>
                <BloomReaderAppBar onOpenFile={onOpenFile} onWifiBookReceived={() => {}} />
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

describe("opening and closing", () => {
    test("the menu button opens the drawer and tells the backend", async () => {
        expect(drawerOpen()).toBe(false);
        await openDrawer();
        expect(setDrawerOpen.mock.calls).toEqual([[{ open: true }]]);
    });

    test("a tap outside the drawer closes it", async () => {
        await openDrawer();
        await act(async () =>
            document.querySelector<HTMLElement>(".MuiBackdrop-root")!.click()
        );
        await until(() => !drawerOpen());
        expect(setDrawerOpen).toHaveBeenLastCalledWith({ open: false });
    });

    test("Android's Back button closes the drawer", async () => {
        await openDrawer();
        await act(async () =>
            listeners.get("closeDrawer")?.forEach((listener) => listener({}))
        );
        await until(() => !drawerOpen());
        expect(setDrawerOpen).toHaveBeenLastCalledWith({ open: false });
    });

    test("the app's version is asked for once, when the drawer first opens", async () => {
        expect(getAppVersion).not.toHaveBeenCalled();
        await openDrawer();
        await act(async () =>
            listeners.get("closeDrawer")?.forEach((listener) => listener({}))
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
                        <BloomReaderAppBar onOpenFile={onOpenFile} onWifiBookReceived={() => {}} />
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
        expect(listeners.get("closeDrawer")?.size ?? 0).toBe(0);
        await openDrawer();
        expect(listeners.get("closeDrawer")?.size).toBe(1);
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
        expect(setDrawerOpen).toHaveBeenLastCalledWith({ open: true });

        await act(async () =>
            [...dialog()!.querySelectorAll("button")]
                .find((b) => b.textContent === "OK")!
                .click()
        );
        await until(() => dialog() === null);
        expect(setDrawerOpen).toHaveBeenLastCalledWith({ open: false });
    });

    test("Android's Back button closes the dialog that an item opened", async () => {
        await openDrawer();
        await act(async () => item("About Bloom")!.click());
        await until(() => !drawerOpen() && dialog() !== null);
        await act(async () =>
            listeners.get("closeDrawer")?.forEach((listener) => listener({}))
        );
        await until(() => dialog() === null);
        // The drawer stays closed: Back closed only the dialog.
        expect(drawerOpen()).toBe(false);
        expect(setDrawerOpen).toHaveBeenLastCalledWith({ open: false });
    });

    test.each([
        "Receive books via USB",
        "Share Bloom Reader app",
        "Find lost books",
    ])("%s is disabled until its feature is built", async (label) => {
        await openDrawer();
        expect(item(label)!.getAttribute("aria-disabled")).toBe("true");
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

    test("bloomlibrary.org opens in the device's browser", async () => {
        await openDrawer();
        const link = [...drawer().querySelectorAll("a")].find(
            (a) => a.textContent === "bloomlibrary.org"
        )!;
        await act(async () => link.click());
        expect(openExternally.mock.calls).toEqual([
            [{ url: "https://bloomlibrary.org" }],
        ]);
    });
});
