import { describe, expect, it } from "vite-plus/test";
import { opensOffEveryMonitor, parseMonitorSetting, windowBounds } from "./windowPlacement.mjs";

// Left to right: a monitor on the left, the primary in the middle, one on the right.
const left = { bounds: { x: -1920, y: 0, width: 1920, height: 1080 }, workArea: { x: -1920, y: 0, width: 1920, height: 1040 } };
const primary = { bounds: { x: 0, y: 0, width: 2560, height: 1440 }, workArea: { x: 0, y: 0, width: 2560, height: 1400 } };
const right = { bounds: { x: 2560, y: 200, width: 1280, height: 1024 }, workArea: { x: 2560, y: 200, width: 1280, height: 984 } };
// In the order that the operating system lists them, which is not left to right.
const displays = [primary, right, left];
const size = { width: 1000, height: 750 };

/** @typedef {import("./windowPlacement.mjs").Rectangle} Rectangle */

describe("parseMonitorSetting", () => {
    it("puts the window off every monitor for headless or 0", () => {
        expect(parseMonitorSetting("headless", 3).choice).toBe("off-every-monitor");
        expect(parseMonitorSetting(" HEADLESS ", 3).choice).toBe("off-every-monitor");
        expect(parseMonitorSetting("0", 3).choice).toBe("off-every-monitor");
    });
    it("reads a monitor that exists", () => {
        expect(parseMonitorSetting("3", 3)).toEqual({ choice: "monitor", monitor: 3 });
    });
    it("places the window normally when the setting is missing, a typo, or a monitor that is not there", () => {
        for (const setting of [undefined, "", "headles", "1.5", "1e0", "0x2", "4", "-1"]) {
            expect(parseMonitorSetting(setting, 3).choice).toBe("normal");
        }
    });
});

describe("opensOffEveryMonitor", () => {
    it("is true only for headless or 0", () => {
        expect(opensOffEveryMonitor("headless")).toBe(true);
        expect(opensOffEveryMonitor("0")).toBe(true);
        expect(opensOffEveryMonitor("1")).toBe(false);
        expect(opensOffEveryMonitor(undefined)).toBe(false);
    });
});

describe("windowBounds", () => {
    it("leaves the window where it would normally open when nothing is asked for", () => {
        expect(windowBounds(undefined, displays, primary, size)).toEqual(size);
    });
    it("counts monitors left to right, and centres the window on the one asked for", () => {
        expect(windowBounds("1", displays, primary, size)).toEqual({ x: -1460, y: 145, width: 1000, height: 750 });
        expect(windowBounds("3", displays, primary, size)).toEqual({ x: 2700, y: 317, width: 1000, height: 750 });
    });
    it("shrinks the window to fit a small monitor", () => {
        const small = { bounds: { x: 0, y: 0, width: 800, height: 600 }, workArea: { x: 0, y: 0, width: 800, height: 560 } };
        expect(windowBounds("1", [small], small, size)).toEqual({ x: 0, y: 0, width: 800, height: 560 });
    });
    it("puts the window below every monitor, in line with the primary", () => {
        const bounds = /** @type {Rectangle} */ (windowBounds("headless", displays, primary, size));
        expect(bounds).toEqual({ x: 0, y: 1440 + 750 * 4 + 1000, width: 1000, height: 750 });
        for (const { bounds: monitor } of displays) {
            expect(bounds.y).toBeGreaterThan(monitor.y + monitor.height);
        }
    });
    it("never goes further down than Windows allows", () => {
        const tall = { ...primary, bounds: { ...primary.bounds, height: 40000 } };
        expect(/** @type {Rectangle} */ (windowBounds("0", [tall], tall, size)).y).toBe(32000);
    });
});
