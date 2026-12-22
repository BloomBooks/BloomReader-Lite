import type { KeyValueStorage } from "bloom-reader-shared/util/keyValueStorage";

/** The project and device that a project ties this phone's analytics to, the existing Bloom Reader's "Stats ID". */
export type StatsId = { project: string; device: string };

/** What the Stats ID needs from the device. Tests give it a fake. */
export type StatsIdDevice = {
    storage: KeyValueStorage;
    /** Whether the app may read the `Bloom` folder, with the storage permission or because the user chose it in the folder picker. */
    canReadBloomFolder: () => Promise<boolean>;
    /**
     * Whether `deviceId.json` can be seen in the `Bloom` folder without permission to read the folder, as the existing
     * Bloom Reader looks for it.
     */
    deviceIdFileVisible: () => boolean;
    /** The text of `deviceId.json` in the `Bloom` folder, or undefined when the folder has none. */
    readDeviceIdFile: () => Promise<string | undefined>;
    /** Shows a long Android toast. */
    showToast: (message: string) => void;
    /** Ties this and every later analytics event to the project and device (Segment's identify and group). */
    identify: (id: StatsId) => Promise<void>;
};

export const STATS_ID_KEY = "bloomreader.analytics.statsId";

/** The file that a project puts in the `Bloom` folder, as the existing Bloom Reader names it. */
export const DEVICE_ID_FILE = "deviceId.json";

/** The existing Bloom Reader's toast when the Stats ID is stored (BloomReaderApplication.reportDeviceIdParseSuccess). */
export const loadedMessage = ({ project, device }: StatsId) =>
    `Device Metadata Loaded\nProject: ${project}\nDevice: ${device}`;
export const JSON_ERROR_MESSAGE = "Unable to load device metadata. JSON formatting error.";

/** A field of deviceId.json as Java's JSONObject.getString reads it: any value but null, as text. */
function field(json: Record<string, unknown>, name: string): string {
    const value = json[name];
    if (value === undefined || value === null) throw new SyntaxError(`deviceId.json has no "${name}".`);
    return typeof value === "string" ? value : JSON.stringify(value);
}

/**
 * The existing Bloom Reader's Stats ID: a project and device that it reads once from `deviceId.json` in the `Bloom`
 * folder, or that the user types in the dialog that a triple tap in the drawer opens. Once stored it is never read from
 * the file again, and it cannot be cleared. While it exists, every analytics event names it.
 */
export function createStatsId(d: StatsIdDevice) {
    const stored = async (): Promise<StatsId | undefined> => {
        const json = await d.storage.getItem(STATS_ID_KEY);
        return json ? (JSON.parse(json) as StatsId) : undefined;
    };
    const store = async (id: StatsId) => {
        await d.storage.setItem(STATS_ID_KEY, JSON.stringify(id));
        d.showToast(loadedMessage(id));
        await d.identify(id);
    };

    // The Stats ID from deviceId.json, which is then stored, or undefined when there is none or it cannot be read.
    const fromFile = async (): Promise<StatsId | undefined> => {
        let text: string | undefined;
        try {
            text = await d.readDeviceIdFile();
        } catch (e) {
            console.warn("Could not read deviceId.json.", e);
            return undefined;
        }
        if (text === undefined) return undefined;
        let id: StatsId;
        try {
            const json = JSON.parse(text) as Record<string, unknown>;
            id = { project: field(json, "project"), device: field(json, "device") };
        } catch (e) {
            console.warn("Could not read deviceId.json.", e);
            d.showToast(JSON_ERROR_MESSAGE);
            return undefined;
        }
        await store(id);
        return id;
    };

    return {
        /**
         * The Stats ID, or undefined when there is none. Until one is stored, it looks for `deviceId.json` each time,
         * as the existing Bloom Reader does each time its drawer opens, and stores and identifies what it finds.
         */
        async get(): Promise<StatsId | undefined> {
            return (await stored()) ?? (await fromFile());
        },

        /** Stores the Stats ID that the user typed, and identifies the device with it. Both must have text. */
        async set(id: StatsId): Promise<void> {
            const trimmed = { project: id.project.trim(), device: id.device.trim() };
            if (!trimmed.project || !trimmed.device) throw new Error("The project and device ID are both required.");
            await store(trimmed);
        },

        /**
         * As analytics starts, identifies the device with the stored Stats ID, as the existing Bloom Reader does at
         * each start, or with the one in `deviceId.json`.
         */
        async setUp(): Promise<void> {
            const id = await stored();
            if (id) await d.identify(id);
            else await fromFile();
        },

        /**
         * Whether the book list asks, as it starts, for the `Bloom` folder, to read `deviceId.json`: when the app may
         * not read the folder and the file is there, as the existing Bloom Reader asks at each start.
         */
        needsBloomFolder: async (): Promise<boolean> => d.deviceIdFileVisible() && !(await d.canReadBloomFolder()),
    };
}

export type StatsIdStore = ReturnType<typeof createStatsId>;
