import type { Arrival } from "../bridge/contract";
import type { BookOrShelf } from "../models/BookOrShelf";

/**
 * The files that arrive without the book list asking for them, kept until the book list takes them (see the contract's
 * `takeArrivals`): a file that another app sent, and the books that arrive in the `Bloom` folder. Each is given once.
 * @param announce Tells the book list that something arrived (the contract's `arrivalsWaiting`).
 */
export function createArrivals(announce: () => void) {
    let waiting: { arrival: Arrival; fromBloomFolder: boolean }[] = [];
    let holdingBloomFolder = false;
    return {
        /** What became of a file that another app sent. */
        fileSent(arrival: Arrival): void {
            waiting.push({ arrival, fromBloomFolder: false });
            announce();
        },

        /**
         * The newest of the books that were added from the `Bloom` folder. It takes the place of one from there that
         * still waits, because the book list announces only the newest, as the existing Bloom Reader does.
         */
        bloomFolderBookAdded(item: BookOrShelf): void {
            waiting = waiting.filter((w) => !w.fromBloomFolder);
            waiting.push({ arrival: { outcome: "added", item }, fromBloomFolder: true });
            if (!holdingBloomFolder) announce();
        },

        /**
         * Whether the book from the `Bloom` folder waits, unannounced, because Bloom Library covers the book list. As
         * in the existing Bloom Reader, whose book list hears of the books in the `Bloom` folder only when it comes back
         * to the front, it is announced once the book list shows again.
         */
        holdBloomFolderBook(hold: boolean): void {
            holdingBloomFolder = hold;
            if (!hold && waiting.some((w) => w.fromBloomFolder)) announce();
        },

        /** Whether Bloom Library covers the book list, as holdBloomFolderBook was last told. */
        holdsBloomFolderBook: (): boolean => holdingBloomFolder,

        /** What arrived since the last call, oldest first, without the book from the `Bloom` folder while it is held. */
        take(): Arrival[] {
            const taken = waiting.filter((w) => !holdingBloomFolder || !w.fromBloomFolder);
            waiting = waiting.filter((w) => !taken.includes(w));
            return taken.map((w) => w.arrival);
        },
    };
}

