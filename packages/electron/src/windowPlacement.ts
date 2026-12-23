// Where the app's window opens: where the user left it, or, for an automation run, where BLOOM_AUTOMATION_MONITOR says.
// The variable follows BloomDesktop's AutomationWindowPlacement.cs, so that one setting places the windows of both
// apps. It applies only to a run started with --automation:
//
//   "2" (a 1-based monitor number, counted left to right)  the window opens on that monitor
//   "headless", or "0" for no monitor at all                the window opens off every monitor
//   absent, empty, or anything else                         the window opens where it normally would
//
// A typo, or a monitor that this machine does not have, places the window normally, so that the developer sees it and
// knows that the setting did not take effect. Whether the window takes the keyboard focus is --dont-disturb's business,
// not this variable's. Kept apart from Electron so that tests can call it.

export const monitorVariable = "BLOOM_AUTOMATION_MONITOR";

export type Rectangle = { x: number; y: number; width: number; height: number };
export type Size = { width: number; height: number };
/** An Electron Display, or anything with its bounds. */
export type Display = { bounds: Rectangle; workArea: Rectangle };
export type MonitorSetting =
    | { choice: "monitor"; monitor: number }
    | { choice: "normal" | "off-every-monitor"; monitor?: undefined };

/** Reads one value of BLOOM_AUTOMATION_MONITOR. */
export function parseMonitorSetting(setting: string | undefined, monitorCount: number): MonitorSetting {
    const trimmed = setting?.trim();
    if (trimmed?.toLowerCase() === "headless" || trimmed === "0") return { choice: "off-every-monitor" };
    // Whole numbers in plain digits only, as BloomDesktop reads them: not "1.0", "1e0" or "0x1".
    const monitor = /^\d+$/.test(trimmed ?? "") ? Number(trimmed) : NaN;
    if (monitor >= 1 && monitor <= monitorCount) {
        return { choice: "monitor", monitor };
    }
    return { choice: "normal" };
}

/** Whether a setting puts the window off every monitor, which needs no knowledge of the monitors. */
export function opensOffEveryMonitor(setting: string | undefined): boolean {
    return parseMonitorSetting(setting, 0).choice === "off-every-monitor";
}

/**
 * The monitors in the order that the variable numbers them: left to right, and top first for two at the same left
 * edge. This is not the number that Windows Settings shows beside each display.
 */
export function monitorsLeftToRight(displays: Display[]): Display[] {
    return [...displays].sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
}

/**
 * The window's bounds for a setting. For normal placement that is only `size`, with no position, so that Windows places
 * it.
 */
export function windowBounds(
    setting: string | undefined,
    displays: Display[],
    primary: Display,
    size: Size
): Rectangle | Size {
    const { choice, monitor } = parseMonitorSetting(setting, displays.length);
    if (choice === "monitor") {
        // Centred in the monitor's working area, and no bigger than it.
        const area = monitorsLeftToRight(displays)[monitor - 1].workArea;
        const width = Math.min(size.width, area.width);
        const height = Math.min(size.height, area.height);
        return {
            x: area.x + Math.round((area.width - width) / 2),
            y: area.y + Math.round((area.height - height) / 2),
            width,
            height,
        };
    }
    if (choice === "off-every-monitor") {
        // Straight below the primary monitor and in line with it, so that Windows still gives the window the primary's
        // scale factor, and far enough down to clear every monitor even at the 400% scale that Windows allows. Windows
        // does not honour a position past about 32000. BloomDesktop's GetBoundsOffEveryMonitor explains each number.
        const lowest = Math.max(...displays.map((display) => display.bounds.y + display.bounds.height));
        return {
            x: primary.workArea.x,
            y: Math.min(32000, lowest + size.height * 4 + 1000),
            width: size.width,
            height: size.height,
        };
    }
    return size;
}

/**
 * What the app keeps of its window between runs. Electron's `windowStatePersistence` is to take this over once it is no
 * longer experimental.
 */
export type WindowState = { bounds: Rectangle; maximized: boolean };

/** How much of the window must be on a monitor, each way, for the user to be able to take hold of it. */
const GRASP = 100;

/**
 * The state to open the window with, from the text that the app stored when it last closed, or undefined when there is
 * none, or when the window would be out of reach, as after a monitor is unplugged.
 */
export function restoredWindow(stored: string | null, displays: Display[]): WindowState | undefined {
    let state: Partial<WindowState> | null;
    try {
        state = JSON.parse(stored ?? "null");
    } catch {
        return undefined;
    }
    const bounds = state?.bounds;
    if (!bounds || ![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)) return undefined;
    // The top of the window has its title bar, which the user drags it by.
    const inReach = displays.some(({ workArea: area }) => {
        const across = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x);
        return across >= GRASP && bounds.y >= area.y && bounds.y <= area.y + area.height - GRASP;
    });
    return inReach ? { bounds, maximized: state?.maximized === true } : undefined;
}

/** One line for the log: what the variable said, and the monitors numbered as the variable numbers them. */
export function describeMonitorSetting(setting: string | undefined, displays: Display[]): string {
    const { choice, monitor } = parseMonitorSetting(setting, displays.length);
    const what = {
        normal: "the window opens where it normally would",
        monitor: `the window opens on monitor ${monitor}`,
        "off-every-monitor": "the window opens off every monitor",
    }[choice];
    const monitors = monitorsLeftToRight(displays)
        .map(({ bounds }, index) => `${index + 1}=(${bounds.x},${bounds.y}) ${bounds.width}x${bounds.height}`)
        .join(", ");
    const value = setting === undefined ? "(not set)" : `'${setting}'`;
    return `${monitorVariable}=${value}: ${what}. Monitors, numbered left to right (not as Windows Settings numbers them): ${monitors}.`;
}
