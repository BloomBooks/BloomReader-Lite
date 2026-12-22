import {
    BackendEventParams,
    Downloads,
    noDownloads,
} from "bloom-reader-shared/dist/bridge/contract";
import { BookOrShelf, displayName } from "bloom-reader-shared/dist/models/BookOrShelf";
import type { IntlShape } from "react-intl";

/** How long the message of a download that failed shows: Android's Toast.LENGTH_LONG, as the existing Bloom Reader's. */
export const DOWNLOAD_FAILED_MS = 3500;

/** A download's message. Each is a new object, by which the strip tells it from the next one. */
export type Notice = { added?: BookOrShelf; failed?: true };

/**
 * What the download strip shows:
 * - `downloads`: the downloads that run, which show the progress bar.
 * - `ready`: once the last download ends with a book added, the existing Bloom Reader's BookReadyView: "Book download
 *   is complete" with READ NOW for `item`, or "Book downloads are complete" with VIEW BOOKS when several downloads ran
 *   at once (no `item`). It stays until its button is tapped or another download starts.
 * - `notice`: a download's message, "<title> added or updated" or "A problem occurred while downloading that book.",
 *   which shows in place of the strip's text for as long as the existing Bloom Reader's toast for it.
 * - `run`: what the downloads did since none ran: whether several ran at once, and the book or shelf added last.
 */
export interface StripState {
    downloads: Downloads;
    ready?: { item?: BookOrShelf };
    notice?: Notice;
    run: { several: boolean; added?: BookOrShelf };
}
export const emptyStrip: StripState = { downloads: noDownloads, run: { several: false } };

export type StripEvent =
    | { type: "downloadsChanged"; params: BackendEventParams<"downloadsChanged"> }
    | { type: "cancelled" }
    | { type: "readyDone" }
    | { type: "noticeDone"; notice: Notice };

/** How the strip changes, as the existing Bloom Reader's DownloadsView changes. */
export function stripReducer(state: StripState, event: StripEvent): StripState {
    switch (event.type) {
        case "downloadsChanged": {
            const { downloads, added, failed } = event.params;
            const notice = added || failed ? { added, failed } : state.notice;
            const run = {
                several: state.run.several || downloads.titles.length > 1,
                added: added ?? state.run.added,
            };
            if (downloads.titles.length > 0)
                // A download that starts takes the place of the bar for the downloads before.
                return { downloads, notice, run };
            const ready = run.added ? { item: run.several ? undefined : run.added } : state.ready;
            return { downloads, notice, ready, run: emptyStrip.run };
        }
        // Cancel stops every download and takes the bar away, with no "complete" bar.
        case "cancelled":
            return { ...state, run: emptyStrip.run };
        // Its button takes the whole strip away, with the message of the download that ended.
        case "readyDone":
            return { ...state, ready: undefined, notice: undefined };
        case "noticeDone":
            return state.notice === event.notice ? { ...state, notice: undefined } : state;
    }
}

/** The text of a download's message: "<title> added or updated", or "A problem occurred while downloading that book." */
export const noticeText = (intl: IntlShape, notice: Notice) =>
    notice.added
        ? intl.formatMessage({ id: "app.bookList.bookAdded" }, { title: displayName(notice.added) })
        : intl.formatMessage({ id: "app.bookList.downloadFailed" });

/** Whether the strip shows anything. */
export const stripShown = (state: StripState) =>
    state.downloads.titles.length > 0 || state.ready !== undefined || state.notice !== undefined;
