import type { Arrival, FileImport, LostBooks } from "bloom-reader-shared/bridge/contract";
import { BookOrShelf, displayName, isShelf } from "bloom-reader-shared/models/BookOrShelf";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { IntlShape, useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { showMessage, showProblem } from "../../api/userMessages";
import { warn } from "../../api/warn";
import { playArrivalSound } from "../arrivalSound";

/** A key for a row. A shelf's id comes from its file and a book's from the backend, so the two could be equal. */
export function itemKey(item: BookOrShelf): string {
    return `${isShelf(item) ? "shelf" : "book"}:${item.id}`;
}

/** The id of the book that opens as it arrives, because the user opened its file, or undefined for any other arrival. */
function bookToOpen(arrival: Arrival): string | undefined {
    if (arrival.outcome === "opened") return arrival.bookId;
    return arrival.outcome === "added" && arrival.open ? arrival.item.id : undefined;
}

/**
 * Says, in a dialog, why a file that another app sent, or that the user picked, was not added. A dialog, because the
 * user has to pick another file, download it again or free space; a book that cannot be read has the title of the
 * existing Bloom Reader's dialog for it, "Failed to import book.".
 */
function showImportFailure(
    intl: IntlShape,
    { fileName, problem }: Extract<FileImport, { outcome: "failed" }>
): void {
    switch (problem) {
        case "notBloomFile":
            return showProblem(intl.formatMessage({ id: "app.openFile.notBloomFile" }));
        case "unreadableBook":
            return showProblem(
                intl.formatMessage({ id: "failed_book_import2" }, { 1: fileName }),
                intl.formatMessage({ id: "failed_book_import" })
            );
        case "unreadableBundle":
            return showProblem(intl.formatMessage({ id: "bundle_import_error" }, { 1: fileName }));
        case "noSpace":
            return showProblem(intl.formatMessage({ id: "bundle_import_out_of_space" }));
    }
}

/** Scrolls the page so that the row is at the top, just below the app bar, which stays at the top of the screen. */
function scrollToTop(row: Element) {
    const appBarHeight =
        document.querySelector("header")?.getBoundingClientRect().height ?? 0;
    window.scrollTo({
        top: window.scrollY + row.getBoundingClientRect().top - appBarHeight,
        behavior: "smooth",
    });
}

/**
 * The books and shelves that arrive in the book list: from Bloom Library, from a file that another app sent or that the
 * user picked, from the `Bloom` folder, from a search for lost books, and over WiFi. As in the existing Bloom Reader,
 * the item that arrived last is highlighted until another arrives or a selection starts, and the list scrolls to it,
 * with a message; a download's message shows in the download strip (see DownloadBar).
 * @param list The rows that the list shows, so that it scrolls to an item once its row is there.
 * @param reading Whether a book covers the list. What arrives meanwhile from another app or the `Bloom` folder waits
 * until the book closes, as the existing Bloom Reader shows it when its book list returns. A download that finishes is
 * announced at once, as the existing Bloom Reader's book list, alive under its reader, announces it.
 * @param openBook Opens a book by its id, for a file that opens as it arrives (see the contract's `takeArrivals`).
 * @param closeBook Closes the book that covers the list, for a file that opens as it arrives.
 */
export function useArrivals(
    list: BookOrShelf[],
    reading: boolean,
    openBook: (bookId: string) => void,
    closeBook: () => void
) {
    const intl = useIntl();
    // The item that arrived last. A new object for each arrival, so that an item that arrives again renders, and
    // scrolls, again.
    const [arrival, setArrival] = useState<{ key: string }>();
    // The item to scroll to once its row is in the list. A ref, because the list scrolls to it once and shows nothing of it.
    const scrollToKey = useRef<string | undefined>(undefined);
    const listRef = useRef<HTMLDivElement>(null);

    // A book or shelf that arrived is highlighted and scrolled to.
    const highlight = useCallback((item: BookOrShelf) => {
        setArrival({ key: itemKey(item) });
        scrollToKey.current = itemKey(item);
    }, []);
    // Most also show a message. A download's message shows in the download strip (see DownloadBar), which shows below
    // Bloom Library too.
    const announce = useCallback(
        (item: BookOrShelf) => {
            highlight(item);
            showMessage(
                intl.formatMessage(
                    { id: "app.bookList.bookAdded" },
                    { title: displayName(item) }
                )
            );
        },
        [intl, highlight]
    );
    // One that arrived from Bloom Library or from a file also plays the arrival sound. The screen that receives books
    // over WiFi plays it itself, as each book arrives.
    const arrive = useCallback(
        (item: BookOrShelf) => {
            playArrivalSound();
            announce(item);
        },
        [announce]
    );
    // A bundle shows only in the list, as in the existing Bloom Reader, which highlights none of its books. Each of its
    // books that cannot be read is named, as the existing Bloom Reader names each that it renames.
    const showImport = useCallback(
        (result: FileImport) => {
            if (result.outcome === "added") arrive(result.item);
            if (result.outcome === "bundleAdded" || result.outcome === "failed")
                result.renamed?.forEach((name) =>
                    showMessage(intl.formatMessage({ id: "renaming_invalid_book" }, { 1: name }))
                );
            if (result.outcome === "failed") showImportFailure(intl, result);
        },
        [arrive, intl]
    );
    const openFileFromDevice = useCallback(() => {
        backend()
            .methods.openFileFromDevice()
            .then(showImport)
            .catch(warn("Could not open a file."));
    }, [showImport]);

    // What arrived while a book is open, which shows when the book closes, as the existing Bloom Reader shows it when
    // its book list returns.
    const held = useRef<Arrival[]>([]);
    // Counts the times that something was held, so that the effect below runs for each.
    const [timesHeld, setTimesHeld] = useState(0);
    // A book that opens as it arrives is highlighted in the list under it, without a sound or a message, because the
    // book itself shows that it arrived.
    const showArrival = useEffectEvent((arrival: Arrival) => {
        const bookId = bookToOpen(arrival);
        if (bookId !== undefined) {
            if (arrival.outcome === "added") highlight(arrival.item);
            openBook(bookId);
        } else if (arrival.outcome !== "opened") showImport(arrival);
    });
    const received = useEffectEvent((arrivals: Arrival[]) => {
        if (reading) {
            held.current.push(...arrivals);
            setTimesHeld((times) => times + 1);
        } else arrivals.forEach((arrival) => showArrival(arrival));
    });
    const takeArrivals = useEffectEvent(() => {
        backend()
            .methods.takeArrivals()
            .then((arrivals) => received(arrivals))
            .catch(warn("Could not check for books that arrived."));
    });
    // An effect, because what arrives waits in the backend. The list asks as it starts, because a file that another app
    // sent may have arrived before the list was ready to hear of it. Not useMountEffect: an Effect Event may be called
    // only from React's own effects.
    useEffect(() => takeArrivals(), []);
    const closeOpenBook = useEffectEvent(closeBook);
    // An effect, because what arrived while a book was open shows once the book has closed, after React has rendered
    // the list again. A file that opens as it arrives closes the book. The backend closes the open book before it adds
    // such a file, but a book that was still being unpacked then may show before the file has been added.
    useEffect(() => {
        if (reading) {
            if (held.current.some((arrival) => bookToOpen(arrival) !== undefined)) closeOpenBook();
            return;
        }
        const arrivedWhileReading = held.current;
        held.current = [];
        arrivedWhileReading.forEach((arrival) => showArrival(arrival));
    }, [reading, timesHeld]);

    // As in the existing Bloom Reader's search of its Bloom folder, the newest book or shelf added is highlighted, and
    // a file that could not be added says so.
    const showLostBooks = useCallback(
        (result: LostBooks) => {
            if (result.outcome !== "searched") return;
            result.failed.forEach((failure) => showImportFailure(intl, failure));
            if (result.newest) arrive(result.newest);
        },
        [arrive, intl]
    );

    // An effect, because the files that other apps send arrive in the backend, outside React.
    useEffect(() => backend().on("arrivalsWaiting", () => takeArrivals()), []);

    // An effect, because it scrolls the page, outside React. A book that is new to the list arrives in the collection
    // after its downloadsChanged, so this waits for its row, which may be on a shelf that the user opens later.
    useEffect(() => {
        const key = scrollToKey.current;
        if (!key) return;
        const row = [
            ...(listRef.current?.querySelectorAll("[data-item-key]") ?? []),
        ].find((element) => element.getAttribute("data-item-key") === key);
        if (!row) return;
        scrollToKey.current = undefined;
        scrollToTop(row);
    }, [arrival, list]);

    return {
        /** The key (see itemKey) of the item that arrived last, which is highlighted. */
        highlightedKey: arrival?.key,
        /** Ends the highlight, as starting or ending a selection does in the existing Bloom Reader. */
        endHighlight: useCallback(() => setArrival(undefined), []),
        /** For the element that holds the rows, which the list scrolls in. */
        listRef,
        /** Highlights and scrolls to an item that arrived over WiFi, with a message. */
        announce,
        /**
         * Highlights and scrolls to an item that a download added, with the arrival sound. DownloadBar, which hears of
         * the downloads, shows its message.
         */
        downloadAdded: useCallback(
            (item: BookOrShelf) => {
                playArrivalSound();
                highlight(item);
            },
            [highlight]
        ),
        /** Shows the system's file picker, and adds the file picked. */
        openFileFromDevice,
        /** Shows what a search for lost books found. */
        showLostBooks,
    };
}
