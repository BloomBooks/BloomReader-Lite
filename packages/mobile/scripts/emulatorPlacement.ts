// How scripts/startEmulator.ts starts the Android emulator for one setting of BLOOM_AUTOMATION_MONITOR. The setting is
// read by packages/electron's windowPlacement.mjs, which says what its values mean, so that one setting places the
// windows of BloomDesktop, the desktop app and the emulator:
//
//   a monitor number     the emulator's window opens near the top left of that monitor
//   "headless" or "0"    the emulator runs with -no-window, so it has no window
//   anything else        the emulator starts as it normally would
//
// Kept apart from the launcher so that tests can call it.

import path from "path";
import { monitorsLeftToRight, monitorVariable, parseMonitorSetting } from "../../electron/src/windowPlacement.mjs";

export { monitorVariable, opensOffEveryMonitor } from "../../electron/src/windowPlacement.mjs";

type Rectangle = { x: number; y: number; width: number; height: number };
/** A monitor's whole area and the part of it that the taskbar leaves free, in the desktop's coordinates. */
export type Monitor = { bounds: Rectangle; workArea: Rectangle };

export type EmulatorLaunch =
    | { choice: "normal" }
    | { choice: "no-window" }
    /** `windowPosition` is where the window's top left corner goes, written to the AVD's emulator-user.ini. */
    | { choice: "monitor"; monitor: number; windowPosition: { x: number; y: number } };

/** How far in from the top left corner of the monitor's working area the emulator's window goes. */
const marginOnMonitor = 40;

/**
 * How to start the emulator for one setting of the variable. The emulator has no option for its window's position, so a
 * chosen monitor is written as the window position that the emulator saves in the AVD's emulator-user.ini.
 */
export function emulatorLaunch(setting: string | undefined, monitors: Monitor[]): EmulatorLaunch {
    const parsed = parseMonitorSetting(setting, monitors.length);
    if (parsed.choice === "off-every-monitor") return { choice: "no-window" };
    if (parsed.choice === "monitor") {
        const area = monitorsLeftToRight(monitors)[parsed.monitor - 1].workArea;
        const windowPosition = { x: area.x + marginOnMonitor, y: area.y + marginOnMonitor };
        return { choice: "monitor", monitor: parsed.monitor, windowPosition };
    }
    return { choice: "normal" };
}

/**
 * The text of an AVD's emulator-user.ini with the window put at `position`. Every other line stays as it was; the two
 * window lines are added when the file lacks them, as it does before the AVD's first run.
 */
export function withWindowPosition(iniText: string, position: { x: number; y: number }): string {
    const lines = iniText.split(/\r?\n/);
    if (lines.at(-1) === "") lines.pop();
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

/**
 * The folders that may hold an AVD's files, in the order that the emulator tries them, from the `<avd>.ini` that the SDK
 * keeps for it in `avdHome`: its `path` line, which follows an AVD moved to another folder or drive, then its `path.rel`
 * line, which is relative to the Android home folder above `avdHome` and follows a moved home.
 */
export function avdFolders(avdIni: string, avdHome: string): string[] {
    const absolute = /^path\s*=\s*(.+?)\s*$/m.exec(avdIni)?.[1];
    const relative = /^path\.rel\s*=\s*(.+?)\s*$/m.exec(avdIni)?.[1];
    return [absolute, relative && path.join(path.dirname(avdHome), relative)].filter((folder): folder is string => !!folder);
}

/** One line for the log: what the variable said, what the launcher does with it, and the monitors as it numbers them. */
export function describeLaunch(setting: string | undefined, launch: EmulatorLaunch, monitors: Monitor[]): string {
    const value = setting === undefined ? "(not set)" : `'${setting}'`;
    if (launch.choice === "no-window") return `${monitorVariable}=${value}: the emulator runs with no window (-no-window).`;
    const what =
        launch.choice === "monitor"
            ? `the emulator's window opens at (${launch.windowPosition.x},${launch.windowPosition.y}) on monitor ${launch.monitor}`
            : "the emulator starts as it normally would";
    const numbered = monitorsLeftToRight(monitors)
        .map(({ bounds }, index) => `${index + 1}=(${bounds.x},${bounds.y}) ${bounds.width}x${bounds.height}`)
        .join(", ");
    return `${monitorVariable}=${value}: ${what}. Monitors, numbered left to right (not as Windows Settings numbers them): ${numbered || "none found"}.`;
}
