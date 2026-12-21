import type { FileImport, LostBooks } from "bloom-reader-shared/dist/bridge/contract";
import { BookOrShelf, displayName, isShelf } from "bloom-reader-shared/dist/models/BookOrShelf";
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import { useCallback, useEffect, useRef, useState } from "react";
import { IntlShape, useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { showToast } from "../../api/showToast";
import { warn } from "../../api/warn";
import { playArrivalSound } from "../arrivalSound";

/** A key for a row. A shelf's id comes from its file and a book's from the backend, so the two could be equal. */
export function itemKey(item: BookOrShelf): string {
    return `${isShelf(item) ? "shelf" : "book"}:${item.id}`;
}

/** The one message that says why a file that another app sent, or that the user picked, was not added. */
function importFailureMessage(
    intl: IntlShape,
    { fileName, problem }: Extract<FileImport, { outcome: "failed" }>
): string {
    switch (problem) {
        case "notBloomFile":
            return intl.formatMessage({ id: "app.openFile.notBloomFile" });
        case "unreadableBook":
            return intl.formatMessage({ id: "failed_book_import2" }, { 1: fileName });
        case "unreadableBundle":
            return intl.formatMessage({ id: "bundle_import_error" }, { 1: fileName });
        case "noSpace":
            return intl.formatMessage({ id: "bundle_import_out_of_space" });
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
 * with a message.
 * @param list The rows that the list shows, so that it scrolls to an item once its row is there.
 */
export function useArrivals(list: BookOrShelf[]) {
    const intl = useIntl();
    // The item that arrived last. A new object for each arrival, so that an item that arrives again renders, and
    // scrolls, again.
    const [arrival, setArrival] = useState<{ key: string }>();
    // The item to scroll to once its row is in the list. A ref, because the list scrolls to it once and shows nothing of it.
    const scrollToKey = useRef<string | undefined>(undefined);
    const listRef = useRef<HTMLDivElement>(null);

    // A book or shelf that arrived is highlighted and scrolled to, with a message.
    const announce = useCallback(
        (item: BookOrShelf) => {
            setArrival({ key: itemKey(item) });
            scrollToKey.current = itemKey(item);
            showToast(
                intl.formatMessage(
                    { id: "app.bookList.bookAdded" },
                    { title: displayName(item) }
                )
            );
        },
        [intl]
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
    // A bundle shows only in the list, as in the existing Bloom Reader, which highlights none of its books.
    const showImport = useCallback(
        (result: FileImport) => {
            if (result.outcome === "added") arrive(result.item);
            else if (result.outcome === "failed")
                showToast(importFailureMessage(intl, result));
        },
        [arrive, intl]
    );
    const openFileFromDevice = useCallback(() => {
        backend()
            .methods.openFileFromDevice()
            .then(showImport)
            .catch(warn("Could not open a file."));
    }, [showImport]);

    const importReceivedFile = useCallback(() => {
        backend()
            .methods.importReceivedFile()
            .then(showImport)
            .catch(warn("Could not add a file."));
    }, [showImport]);

    // A file that another app sent may have arrived before the list loaded, so the list asks for one as it starts.
    useMountEffect(importReceivedFile);

    const takeArrivedBook = useCallback(() => {
        backend()
            .methods.takeArrivedBook()
            .then(showImport)
            .catch(warn("Could not check for books from the Bloom folder."));
    }, [showImport]);
    // Books may arrive in the Bloom folder while the list is not showing, so the list asks for the newest as it starts.
    useMountEffect(takeArrivedBook);

    // As in the existing Bloom Reader's search of its Bloom folder, the newest book or shelf added is highlighted, and
    // a file that could not be added says so.
    const showLostBooks = useCallback(
        (result: LostBooks) => {
            if (result.outcome !== "searched") return;
            result.failed.forEach((failure) => showToast(importFailureMessage(intl, failure)));
            if (result.newest) arrive(result.newest);
        },
        [arrive, intl]
    );

    // An effect, because the downloads and the files that other apps send arrive in the backend, outside React. It
    // subscribes again when the UI language changes, because the messages that it shows are in that language.
    // DownloadBar shows how the downloads go.
    useEffect(() => {
        const client = backend();
        const unsubscribe = [
            client.on("downloadsChanged", ({ added, failed }) => {
                if (added) arrive(added);
                else if (failed)
                    showToast(intl.formatMessage({ id: "app.bookList.downloadFailed" }));
            }),
            client.on("fileReceived", importReceivedFile),
            client.on("oldBloomFolderBooksAdded", takeArrivedBook),
        ];
        return () => unsubscribe.forEach((stop) => stop());
    }, [intl, arrive, importReceivedFile, takeArrivedBook]);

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
        /** Shows the system's file picker, and adds the file picked. */
        openFileFromDevice,
        /** Shows what a search for lost books found. */
        showLostBooks,
    };
}
