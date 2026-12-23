import { describe, expect, it } from "vite-plus/test";
import { opensOffEveryMonitor, parseMonitorSetting, type Rectangle, restoredWindow, windowBounds } from "./windowPlacement";

// Left to right: a monitor on the left, the primary in the middle, one on the right.
const left = { bounds: { x: -1920, y: 0, width: 1920, height: 1080 }, workArea: { x: -1920, y: 0, width: 1920, height: 1040 } };
const primary = { bounds: { x: 0, y: 0, width: 2560, height: 1440 }, workArea: { x: 0, y: 0, width: 2560, height: 1400 } };
const right = { bounds: { x: 2560, y: 200, width: 1280, height: 1024 }, workArea: { x: 2560, y: 200, width: 1280, height: 984 } };
// In the order that the operating system lists them, which is not left to right.
const displays = [primary, right, left];
const size = { width: 1000, height: 750 };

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
        const bounds = windowBounds("headless", displays, primary, size) as Rectangle;
        expect(bounds).toEqual({ x: 0, y: 1440 + 750 * 4 + 1000, width: 1000, height: 750 });
        for (const { bounds: monitor } of displays) {
            expect(bounds.y).toBeGreaterThan(monitor.y + monitor.height);
        }
    });
    it("never goes further down than Windows allows", () => {
        const tall = { ...primary, bounds: { ...primary.bounds, height: 40000 } };
        expect((windowBounds("0", [tall], tall, size) as Rectangle).y).toBe(32000);
    });
});

describe("restoredWindow", () => {
    const stored = (bounds: Partial<Rectangle>, maximized = false) => JSON.stringify({ bounds, maximized });
    const onRight = { x: 2600, y: 300, width: 900, height: 700 };

    it("opens the window where the user left it, and maximized if it was", () => {
        expect(restoredWindow(stored(onRight), displays)).toEqual({ bounds: onRight, maximized: false });
        expect(restoredWindow(stored(onRight, true), displays)).toEqual({ bounds: onRight, maximized: true });
    });
    it("does not open it on a monitor that is gone", () => {
        expect(restoredWindow(stored(onRight), [primary, left])).toBeUndefined();
    });
    it("does not open it with its title bar above the screen, or with too little of it to take hold of", () => {
        expect(restoredWindow(stored({ ...onRight, y: 100 }), displays)).toBeUndefined();
        expect(restoredWindow(stored({ ...onRight, x: 3800 }), displays)).toBeUndefined();
    });
    it("ignores what is missing or damaged", () => {
        expect(restoredWindow(null, displays)).toBeUndefined();
        expect(restoredWindow("{", displays)).toBeUndefined();
        expect(restoredWindow(stored({ x: 1, y: 1 }), displays)).toBeUndefined();
    });
});
