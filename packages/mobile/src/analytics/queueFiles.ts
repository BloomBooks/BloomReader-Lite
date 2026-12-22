import AsyncStorage from "@react-native-async-storage/async-storage";
import type { KeyValueStorage, RemovableKeyValueStorage } from "@shared/util/keyValueStorage";
import { File, Paths } from "expo-file-system";
import { ensureFolder } from "../util/FileUtil";
import { Path } from "../util/Path";

/** What `createQueueFiles` needs from the device. Tests give it a fake. */
export type QueueFilesDevice = {
    /** The text of a file in the analytics folder, or null when there is none. */
    read(name: string): Promise<string | null>;
    /** Writes a file in the analytics folder, in place of any file of that name, so that it is whole or unchanged. */
    write(name: string, text: string): Promise<void>;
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
 */
export function createQueueFiles(d: QueueFilesDevice = queueFilesDevice): KeyValueStorage {
    // The queues saved to their files in this run, which AsyncStorage no longer holds.
    const moved = new Set<string>();
    return {
        getItem: async (key) => (await d.read(key)) ?? (await d.earlier.getItem(key)),
        setItem: async (key, value) => {
            await d.write(key, value);
            if (moved.has(key)) return;
            await d.earlier.removeItem(key);
            moved.add(key);
        },
    };
}

const FOLDER = Path.join(Paths.document.uri, "analytics");

const queueFilesDevice: QueueFilesDevice = {
    read: async (name) => {
        const file = new File(FOLDER, name);
        return file.exists ? file.text() : null;
    },
    write: async (name, text) => {
        ensureFolder(FOLDER);
        // Written beside the queue and then renamed over it, so that an app that stops while it writes keeps the
        // queue as it was.
        const written = new File(FOLDER, `${name}.new`);
        await written.write(text);
        await written.move(new File(FOLDER, name), { overwrite: true });
    },
    earlier: AsyncStorage,
};
