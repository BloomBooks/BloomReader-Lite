import { describe, expect, it } from "vite-plus/test";
import { emulatorLaunch, parseMonitorSetting, withWindowPosition, type Monitor } from "./emulatorPlacement.ts";

// Left to right: a monitor on the left, the primary in the middle, one on the right.
const left: Monitor = { bounds: { x: -1920, y: 0, width: 1920, height: 1080 }, workArea: { x: -1920, y: 0, width: 1920, height: 1040 } };
const primary: Monitor = { bounds: { x: 0, y: 0, width: 2560, height: 1440 }, workArea: { x: 160, y: 0, width: 2400, height: 1440 } };
const right: Monitor = { bounds: { x: 2560, y: 200, width: 1280, height: 1024 }, workArea: { x: 2560, y: 200, width: 1280, height: 984 } };
// In the order that the operating system lists them, which is not left to right.
const monitors = [primary, right, left];

describe("parseMonitorSetting", () => {
    it("runs the emulator with no window for headless or 0", () => {
        expect(parseMonitorSetting("headless", 3)).toEqual({ choice: "no-window" });
        expect(parseMonitorSetting(" HEADLESS ", 3)).toEqual({ choice: "no-window" });
        expect(parseMonitorSetting("0", 3)).toEqual({ choice: "no-window" });
        // No monitors need to be known for that.
        expect(parseMonitorSetting("headless", 0)).toEqual({ choice: "no-window" });
    });
    it("reads a monitor that exists", () => {
        expect(parseMonitorSetting("3", 3)).toEqual({ choice: "monitor", monitor: 3 });
    });
    it("starts the emulator normally when the setting is missing, a typo, or a monitor that is not there", () => {
        for (const setting of [undefined, "", "headles", "1.5", "1e0", "0x2", "4", "-1"]) {
            expect(parseMonitorSetting(setting, 3)).toEqual({ choice: "normal" });
        }
    });
});

describe("emulatorLaunch", () => {
    it("adds -no-window for headless, and leaves the window's position alone", () => {
        expect(emulatorLaunch("headless", monitors)).toEqual({ choice: "no-window", args: ["-no-window"] });
    });
    it("counts monitors left to right, and puts the window inside the working area of the one asked for", () => {
        expect(emulatorLaunch("1", monitors)).toEqual({ choice: "monitor", args: [], windowPosition: { x: -1880, y: 40 } });
        expect(emulatorLaunch("2", monitors).windowPosition).toEqual({ x: 200, y: 40 });
        expect(emulatorLaunch("3", monitors).windowPosition).toEqual({ x: 2600, y: 240 });
    });
    it("starts the emulator normally when nothing is asked for, or the monitors are unknown", () => {
        expect(emulatorLaunch(undefined, monitors)).toEqual({ choice: "normal", args: [] });
        expect(emulatorLaunch("1", [])).toEqual({ choice: "normal", args: [] });
    });
});

describe("withWindowPosition", () => {
    it("changes the window's position and keeps the AVD's other settings", () => {
        const before = "window.x = 100\r\nwindow.y = 100\r\nwindow.scale = -1.000000\r\nuuid = 1795211187728\r\n";
        expect(withWindowPosition(before, { x: -1880, y: 40 })).toBe(
            "window.x = -1880\nwindow.y = 40\nwindow.scale = -1.000000\nuuid = 1795211187728\n",
        );
    });
    it("adds the position to a file that lacks it, or to no file at all", () => {
        expect(withWindowPosition("uuid = 1\n", { x: 5, y: 6 })).toBe("uuid = 1\nwindow.x = 5\nwindow.y = 6\n");
        expect(withWindowPosition("", { x: 5, y: 6 })).toBe("window.x = 5\nwindow.y = 6\n");
    });
});
