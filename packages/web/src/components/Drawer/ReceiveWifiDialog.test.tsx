import type { WifiProgress } from "bloom-reader-shared/dist/bridge/contract";
import type { Book } from "bloom-reader-shared/dist/models/BookOrShelf";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { androidAppVersion } from "../../api/appVersion.testFixture";
import { englishMessages } from "../../l10n/messages";
import { AppBarWithDrawer } from "./AppBarWithDrawer.testHarness";

const { listeners, setHandlesBack, startWifiReceive, stopWifiReceive, playArrivalSound } =
    vi.hoisted(() => ({
        listeners: new Map<string, Set<(params: unknown) => void>>(),
        setHandlesBack: vi.fn(async (_params: { handles: boolean }) => {}),
        startWifiReceive: vi.fn(async () => {}),
        stopWifiReceive: vi.fn(async () => {}),
        playArrivalSound: vi.fn(),
    }));
vi.mock("../../api/backend", () => ({
    backend: () => ({
        methods: {
            setHandlesBack,
            getAppVersion: async () => androidAppVersion("3.4.0"),
            sendReadingStats: async () => ({ allSent: true }),
            getStatsId: async () => ({ statsId: null }),
            showsLocationCheck: async () => ({ shown: false }),
            startWifiReceive,
            stopWifiReceive,
        },
        on: (event: string, listener: (params: unknown) => void) => {
            const set = listeners.get(event) ?? new Set();
            listeners.set(event, set.add(listener));
            return () => set.delete(listener);
        },
    }),
}));
vi.mock("../arrivalSound", () => ({ playArrivalSound }));

// Tells React that act() wraps each update here, as in a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;

const onWifiBookReceived = vi.fn();
let container: HTMLDivElement;
let root: Root;

function book(title: string): Book {
    return {
        id: title,
        title,
        allTitles: {},
        tags: [],
        features: [],
        hasThumbnail: false,
        modifiedAt: 1,
    };
}

beforeEach(async () => {
    listeners.clear();
    setHandlesBack.mockClear();
    startWifiReceive.mockClear();
    stopWifiReceive.mockClear();
    playArrivalSound.mockClear();
    onWifiBookReceived.mockClear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
        root.render(
            <IntlProvider locale="en" messages={englishMessages}>
                <AppBarWithDrawer onWifiBookReceived={onWifiBookReceived} />
            </IntlProvider>
        )
    );
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

const screen = () => document.querySelector<HTMLElement>(".MuiDialog-paper");
const progressText = () =>
    document.querySelector<HTMLElement>("[data-testid=wifi-progress]")!.textContent;
const drawerOpen = () => {
    const modal = document.querySelector(".MuiDrawer-root");
    return modal !== null && !modal.classList.contains("MuiModal-hidden");
};

/** Waits for MUI's transitions, which take real time, until the condition holds. */
async function until(condition: () => boolean) {
    for (let i = 0; i < 100 && !condition(); i++)
        await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(condition()).toBe(true);
}

function send(event: string, params: unknown) {
    act(() => listeners.get(event)?.forEach((listener) => listener(params)));
}
const progress = (p: WifiProgress) => send("wifiProgress", p);

async function openScreen() {
    await act(async () => document.querySelector<HTMLElement>("header button")!.click());
    await until(drawerOpen);
    const item = [...document.querySelectorAll<HTMLElement>(".MuiListItemButton-root")].find(
        (b) => b.textContent === "Receive books via WiFi"
    )!;
    await act(async () => item.click());
    await until(() => !drawerOpen() && screen() !== null);
}

async function pressOk() {
    const ok = [...screen()!.querySelectorAll("button")].find((b) => b.textContent === "OK")!;
    await act(async () => ok.click());
    await until(() => screen() === null);
}

test("Receive books via WiFi closes the drawer, shows the screen and starts receiving", async () => {
    await openScreen();
    expect(screen()!.textContent).toContain("Receive books from Bloom on a computer, over Wifi");
    expect(
        screen()!.querySelector("[role=img]")!.getAttribute("aria-label")
    ).toBe("depiction of a book transferring from a laptop to a mobile device");
    expect(startWifiReceive).toHaveBeenCalledOnce();
    expect(stopWifiReceive).not.toHaveBeenCalled();
    // Android's Back button closes the screen while it shows.
    expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: true });
});

test("shows each step that the backend reports, in order", async () => {
    await openScreen();
    progress({ step: "looking", network: '"HomeNet"' });
    progress({ step: "requesting", title: "The Moon", sender: "OFFICE-PC", newVersion: false });
    progress({ step: "downloading" });
    progress({ step: "done", item: book("The Moon") });
    expect(progressText()).toBe(
        'Looking for book advertisements on WiFi network "HomeNet"…\n\n' +
            'Found "The Moon" from "OFFICE-PC", requesting…\n' +
            "Downloading…\n" +
            "Done.\n\n"
    );
});

test("plays the arrival sound as each transfer ends, whether or not it worked", async () => {
    await openScreen();
    progress({ step: "downloading" });
    expect(playArrivalSound).not.toHaveBeenCalled();
    progress({ step: "failed" });
    expect(playArrivalSound).toHaveBeenCalledOnce();
    progress({ step: "done", item: book("The Moon") });
    expect(playArrivalSound).toHaveBeenCalledTimes(2);
});

test("OK closes the screen, stops receiving, and gives the last book that arrived", async () => {
    await openScreen();
    progress({ step: "done", item: book("The Moon") });
    progress({ step: "failed" });
    progress({ step: "done", item: book("Spider") });
    expect(onWifiBookReceived).not.toHaveBeenCalled();
    await pressOk();
    expect(stopWifiReceive).toHaveBeenCalledOnce();
    expect(onWifiBookReceived.mock.calls).toEqual([[book("Spider")]]);
    expect(setHandlesBack).toHaveBeenLastCalledWith({ handles: false });
});

test("closing the screen after no book arrived gives nothing", async () => {
    await openScreen();
    progress({ step: "noWifi" });
    await pressOk();
    expect(stopWifiReceive).toHaveBeenCalledOnce();
    expect(onWifiBookReceived).not.toHaveBeenCalled();
});

test("Android's Back button closes the screen, and gives the last book that arrived", async () => {
    await openScreen();
    progress({ step: "done", item: book("The Moon") });
    send("backPressed", {});
    await until(() => screen() === null);
    expect(drawerOpen()).toBe(false);
    expect(stopWifiReceive).toHaveBeenCalledOnce();
    expect(onWifiBookReceived.mock.calls).toEqual([[book("The Moon")]]);
});

test("a screen opened again starts with no progress and no books", async () => {
    await openScreen();
    progress({ step: "done", item: book("The Moon") });
    await pressOk();
    onWifiBookReceived.mockClear();
    await openScreen();
    expect(progressText()).toBe("");
    expect(startWifiReceive).toHaveBeenCalledTimes(2);
    await pressOk();
    expect(onWifiBookReceived).not.toHaveBeenCalled();
});
