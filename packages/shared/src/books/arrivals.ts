import type { Arrival } from "../bridge/contract";
import type { BookOrShelf } from "../models/BookOrShelf";

/**
 * The files that arrive without the book list asking for them, kept until the book list takes them (see the contract's
 * `takeArrivals`): a file that another app sent, and the books that arrive in the `Bloom` folder. Each is given once.
 * @param announce Tells the book list that something arrived (the contract's `arrivalsWaiting`).
 */
export function createArrivals(announce: () => void) {
    let waiting: { arrival: Arrival; fromBloomFolder: boolean }[] = [];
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
            announce();
        },

        /** What arrived since the last call, oldest first. */
        take(): Arrival[] {
            const taken = waiting.map((w) => w.arrival);
            waiting = [];
            return taken;
        },
    };
}

export type Arrivals = ReturnType<typeof createArrivals>;
