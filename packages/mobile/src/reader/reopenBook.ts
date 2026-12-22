/** The key under which the app keeps the path of the open book, while one is open. */
export const OPEN_BOOK_KEY = "bloomreader.openBook";

/** What `createBookReopener` needs from the device. */
export type BookReopenerDevice = {
    /** Where the path is kept, so that it outlives the app's process. React Native's AsyncStorage has this shape. */
    storage: {
        getItem(key: string): Promise<string | null>;
        setItem(key: string, value: string): Promise<void>;
        removeItem(key: string): Promise<void>;
    };
    /**
     * Whether Android made the app's activity again from the state that it saved, as it does when it ended the app's
     * process while the app was in the background and the user comes back to it. False on a fresh start.
     */
    activityRecreated(): boolean;
};

/**
 * Brings back the book that was open when Android ended the app's process in the background, as the existing Bloom
 * Reader's ReaderActivity comes back when Android recreates it. A fresh start, such as after the user swiped the app
 * away, shows the book list, because the activity was not recreated then.
 */
export function createBookReopener(device: BookReopenerDevice) {
    let taken = false;
    return {
        /** Keeps the path of the book that has just opened. */
        opened(path: string): Promise<void> {
            return device.storage.setItem(OPEN_BOOK_KEY, path);
        },
        /** Forgets the book that has just closed. */
        closed(): Promise<void> {
            return device.storage.removeItem(OPEN_BOOK_KEY);
        },
        /**
         * The path of the book to open again, once per run of the app: the book that was open when the process ended,
         * if Android recreated the activity, or else undefined. Forgets the path either way.
         */
        async take(): Promise<string | undefined> {
            if (taken) return undefined;
            taken = true;
            const path = await device.storage.getItem(OPEN_BOOK_KEY);
            if (path === null) return undefined;
            await device.storage.removeItem(OPEN_BOOK_KEY);
            return device.activityRecreated() ? path : undefined;
        },
    };
}
