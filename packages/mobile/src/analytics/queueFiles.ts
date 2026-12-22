import AsyncStorage from "@react-native-async-storage/async-storage";
import type { KeyValueStorage, RemovableKeyValueStorage } from "bloom-reader-shared/util/keyValueStorage";
import { File, Paths } from "expo-file-system";
import { ensureFolder } from "../util/FileUtil";
import { Path } from "../util/Path";

/** What `createQueueFiles` needs from the device. Tests give it a fake. */
export type QueueFilesDevice = {
    /** The text of a file in the analytics folder, or null when there is none. */
    read(name: string): Promise<string | null>;
    /** Writes a file in the analytics folder, in place of any file of that name. */
    write(name: string, text: string): Promise<void>;
    /**
     * Renames a file in the analytics folder over another. On Android, Expo deletes the file that it replaces before
     * it renames, so an app that stops between the two leaves only the file renamed.
     */
    replace(from: string, to: string): Promise<void>;
    /** Where an earlier build of the app kept the queues: AsyncStorage. */
    earlier: RemovableKeyValueStorage;
};

/**
 * Keeps each analytics queue in a file of its own, with the storage's shape that the queue takes (see
 * createEventQueue). Not in one AsyncStorage value: AsyncStorage on Android keeps at most about 6 MB for the whole
 * app and reads back one value of at most about 2 MB, and a full queue of 1000 events, at 1–2 KB each, comes near
 * that; a value that cannot be read back loses every event in it. A file has no such limit, as the existing Bloom
 * Reader's queue file has none. A queue that an earlier build kept in AsyncStorage is read from there until the queue
 * is saved to its file, which removes it from AsyncStorage.
 *
 * A queue is written whole beside its file, then renamed over it, so that an app that stops while it saves keeps the
 * queue as it was, or, when it stopped after the old file went, the new one. A queue is JSON, so a new file that the
 * app stopped while it wrote, which is not, is passed over.
 */
export function createQueueFiles(d: QueueFilesDevice = queueFilesDevice): KeyValueStorage {
    // The queues read from AsyncStorage, which leave it once they are saved to their files.
    const fromEarlier = new Set<string>();
    return {
        getItem: async (key) => {
            const text = await d.read(key);
            if (text !== null) return text;
            const saved = await d.read(written(key));
            if (saved !== null && isJson(saved)) {
                // Renamed into place now, so that the next save, which writes the new file again, cannot lose it.
                await d.replace(written(key), key);
                return saved;
            }
            const earlier = await d.earlier.getItem(key);
            if (earlier !== null) fromEarlier.add(key);
            return earlier;
        },
        setItem: async (key, value) => {
            await d.write(written(key), value);
            await d.replace(written(key), key);
            if (!fromEarlier.delete(key)) return;
            await d.earlier.removeItem(key);
        },
    };
}

function isJson(text: string): boolean {
    try {
        JSON.parse(text);
        return true;
    } catch {
        return false;
    }
}

/** The name under which a queue is written before it takes the place of its file. */
const written = (name: string) => `${name}.new`;

const FOLDER = Path.join(Paths.document.uri, "analytics");

const queueFilesDevice: QueueFilesDevice = {
    read: async (name) => {
        const file = new File(FOLDER, name);
        return file.exists ? file.text() : null;
    },
    write: async (name, text) => {
        ensureFolder(FOLDER);
        await new File(FOLDER, name).write(text);
    },
    replace: async (from, to) => new File(FOLDER, from).move(new File(FOLDER, to), { overwrite: true }),
    earlier: AsyncStorage,
};
