import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { createStatsId, JSON_ERROR_MESSAGE, STATS_ID_KEY, StatsId, StatsIdDevice } from "./statsId";

let stored: Map<string, string>;
let toasts: string[];
let identified: StatsId[];
let file: string | undefined;
let device: StatsIdDevice;

beforeEach(() => {
    stored = new Map();
    toasts = [];
    identified = [];
    file = undefined;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    device = {
        storage: {
            getItem: async (key) => stored.get(key) ?? null,
            setItem: async (key, value) => {
                stored.set(key, value);
            },
        },
        canReadBloomFolder: async () => false,
        deviceIdFileVisible: () => false,
        readDeviceIdFile: vi.fn(async () => file),
        showToast: (message) => toasts.push(message),
        identify: async (id) => {
            identified.push(id);
        },
    };
});

const loaded = "Device Metadata Loaded\nProject: Ghana\nDevice: tab-7";

describe("get", () => {
    test("without a Stats ID or deviceId.json, there is none", async () => {
        expect(await createStatsId(device).get()).toBeUndefined();
        expect(toasts).toEqual([]);
    });

    test("reads deviceId.json, stores it with the existing Bloom Reader's toast, and identifies the device", async () => {
        file = JSON.stringify({ project: "Ghana", device: "tab-7" });
        const statsId = createStatsId(device);
        expect(await statsId.get()).toEqual({ project: "Ghana", device: "tab-7" });
        expect(toasts).toEqual([loaded]);
        expect(identified).toEqual([{ project: "Ghana", device: "tab-7" }]);

        // Once stored, the file is not read again, even when it changes.
        file = JSON.stringify({ project: "Peru", device: "x" });
        expect(await statsId.get()).toEqual({ project: "Ghana", device: "tab-7" });
        expect(device.readDeviceIdFile).toHaveBeenCalledOnce();
    });

    test("reads a value that is not text as text, as Java's getString does", async () => {
        file = JSON.stringify({ project: "Ghana", device: 7 });
        expect(await createStatsId(device).get()).toEqual({ project: "Ghana", device: "7" });
    });

    test.each([
        ["malformed JSON", "{ project: "],
        ["a missing field", JSON.stringify({ project: "Ghana" })],
    ])("a file with %s gives the existing Bloom Reader's JSON error toast, and no Stats ID", async (_, text) => {
        file = text;
        expect(await createStatsId(device).get()).toBeUndefined();
        expect(toasts).toEqual([JSON_ERROR_MESSAGE]);
        expect(stored.has(STATS_ID_KEY)).toBe(false);
    });

    test("a file that cannot be read gives no Stats ID and no toast", async () => {
        device.readDeviceIdFile = async () => {
            throw new Error("denied");
        };
        expect(await createStatsId(device).get()).toBeUndefined();
        expect(toasts).toEqual([]);
    });
});

describe("set, from the dialog", () => {
    test("stores the trimmed values with the toast, and identifies the device", async () => {
        const statsId = createStatsId(device);
        await statsId.set({ project: " Ghana ", device: "tab-7 " });
        expect(await statsId.get()).toEqual({ project: "Ghana", device: "tab-7" });
        expect(toasts).toEqual([loaded]);
        expect(identified).toEqual([{ project: "Ghana", device: "tab-7" }]);
    });

    test("refuses a blank project or device", async () => {
        const statsId = createStatsId(device);
        await expect(statsId.set({ project: " ", device: "tab-7" })).rejects.toThrow();
        await expect(statsId.set({ project: "Ghana", device: "" })).rejects.toThrow();
        expect(stored.has(STATS_ID_KEY)).toBe(false);
    });
});

describe("setUp, as analytics starts", () => {
    test("identifies the device with the stored Stats ID, without a toast", async () => {
        stored.set(STATS_ID_KEY, JSON.stringify({ project: "Ghana", device: "tab-7" }));
        await createStatsId(device).setUp();
        expect(identified).toEqual([{ project: "Ghana", device: "tab-7" }]);
        expect(toasts).toEqual([]);
    });

    test("reads deviceId.json when none is stored", async () => {
        file = JSON.stringify({ project: "Ghana", device: "tab-7" });
        await createStatsId(device).setUp();
        expect(identified).toEqual([{ project: "Ghana", device: "tab-7" }]);
        expect(toasts).toEqual([loaded]);
    });

    test("does nothing without a Stats ID", async () => {
        await createStatsId(device).setUp();
        expect(identified).toEqual([]);
    });
});

test.each([
    [false, true, true],
    [true, true, false],
    [false, false, false],
])(
    "the book list asks for the Bloom folder (may read it: %s, deviceId.json seen: %s): %s",
    async (canRead, visible, ask) => {
        device.canReadBloomFolder = async () => canRead;
        device.deviceIdFileVisible = () => visible;
        expect(await createStatsId(device).needsBloomFolder()).toBe(ask);
    }
);
