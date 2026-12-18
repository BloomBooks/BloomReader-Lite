// How scripts/startEmulator.ts starts the Android emulator, following BloomDesktop's AutomationWindowPlacement.cs and
// packages/electron's windowPlacement.mjs, so that one setting of BLOOM_AUTOMATION_MONITOR places the windows of all
// three. As there, the variable applies only to a run started with --automation:
//
//   "2" (a 1-based monitor number, counted left to right)  the emulator's window opens on that monitor
//   "headless", or "0" for no monitor at all                the emulator runs with -no-window, so it has no window
//   absent, empty, or anything else                         the emulator starts as it normally would
//
// A typo, or a monitor that this machine does not have, starts the emulator normally, so that the developer sees it and
// knows that the setting did not take effect. Whether the emulator takes the focus is --dont-disturb's business, not this
// variable's. Kept apart from the launcher so that tests can call it.

export const monitorVariable = "BLOOM_AUTOMATION_MONITOR";

/** A monitor's whole area and the part of it that the taskbar leaves free, in the desktop's coordinates. */
export type Monitor = {
    bounds: { x: number; y: number; width: number; height: number };
    workArea: { x: number; y: number; width: number; height: number };
};

export type MonitorChoice =
    | { choice: "normal" }
    | { choice: "monitor"; monitor: number }
    | { choice: "no-window" };

/** Reads one value of BLOOM_AUTOMATION_MONITOR, as BloomDesktop and packages/electron read it. */
export function parseMonitorSetting(setting: string | undefined, monitorCount: number): MonitorChoice {
    const trimmed = setting?.trim() ?? "";
    if (trimmed.toLowerCase() === "headless" || trimmed === "0") return { choice: "no-window" };
    // Whole numbers in plain digits only, as BloomDesktop reads them: not "1.0", "1e0" or "0x1".
    const monitor = /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
    if (monitor >= 1 && monitor <= monitorCount) return { choice: "monitor", monitor };
    return { choice: "normal" };
}

/**
 * The monitors in the order that the variable numbers them: left to right, and top first for two at the same left
 * edge. This is not the number that Windows Settings shows beside each display.
 */
export function monitorsLeftToRight(monitors: Monitor[]): Monitor[] {
    return [...monitors].sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
}

/** How far in from the top left corner of the monitor's working area the emulator's window goes. */
const marginOnMonitor = 40;

export type EmulatorLaunch = {
    /** What the variable asked for. */
    choice: MonitorChoice["choice"];
    /** Options for the emulator's command line. */
    args: string[];
    /** Where the window's top left corner goes, written to the AVD's emulator-user.ini; absent to leave it alone. */
    windowPosition?: { x: number; y: number };
};

/**
 * How to start the emulator for one setting of the variable. The emulator has no option for its window's position, so a
 * chosen monitor is written as the window position that the emulator saves in the AVD's emulator-user.ini.
 */
export function emulatorLaunch(setting: string | undefined, monitors: Monitor[]): EmulatorLaunch {
    const parsed = parseMonitorSetting(setting, monitors.length);
    if (parsed.choice === "no-window") return { choice: "no-window", args: ["-no-window"] };
    if (parsed.choice === "monitor") {
        const area = monitorsLeftToRight(monitors)[parsed.monitor - 1].workArea;
        return { choice: "monitor", args: [], windowPosition: { x: area.x + marginOnMonitor, y: area.y + marginOnMonitor } };
    }
    return { choice: "normal", args: [] };
}

/**
 * The text of an AVD's emulator-user.ini with the window put at `position`. Every other line stays as it was; the two
 * window lines are added when the file lacks them, as it does before the AVD's first run.
 */
export function withWindowPosition(iniText: string, position: { x: number; y: number }): string {
    const lines = iniText.split(/\r?\n/).filter((line, index, all) => line !== "" || index < all.length - 1);
    const wanted = { "window.x": position.x, "window.y": position.y };
    const seen = new Set<string>();
    const result = lines.map((line) => {
        const key = line.split("=")[0].trim();
        if (key in wanted) {
            seen.add(key);
            return `${key} = ${wanted[key as keyof typeof wanted]}`;
        }
        return line;
    });
    for (const [key, value] of Object.entries(wanted)) {
        if (!seen.has(key)) result.push(`${key} = ${value}`);
    }
    return result.join("\n") + "\n";
}

/** One line for the log: what the variable said, what the launcher does with it, and the monitors as it numbers them. */
export function describeLaunch(setting: string | undefined, monitors: Monitor[]): string {
    const launch = emulatorLaunch(setting, monitors);
    const what = {
        normal: "the emulator starts as it normally would",
        monitor: `the emulator's window opens at (${launch.windowPosition?.x},${launch.windowPosition?.y}) on monitor ${setting?.trim()}`,
        "no-window": "the emulator runs with no window (-no-window)",
    }[launch.choice];
    const numbered = monitorsLeftToRight(monitors)
        .map(({ bounds }, index) => `${index + 1}=(${bounds.x},${bounds.y}) ${bounds.width}x${bounds.height}`)
        .join(", ");
    const value = setting === undefined ? "(not set)" : `'${setting}'`;
    return `${monitorVariable}=${value}: ${what}. Monitors, numbered left to right (not as Windows Settings numbers them): ${numbered || "none found"}.`;
}
