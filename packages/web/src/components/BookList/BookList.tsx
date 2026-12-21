/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import Button from "@mui/material/Button";

import SearchIcon from "@mui/icons-material/Search";
import {
    BookCollection,
    emptyBookCollection,
} from "bloom-reader-shared/dist/models/BookCollection";
import {
    Book,
    BookOrShelf,
    Shelf,
    displayName,
    isShelf,
    recursiveListForShelf,
    sortedListForShelf,
} from "bloom-reader-shared/dist/models/BookOrShelf";
import type { FileImport, LostBooks } from "bloom-reader-shared/dist/bridge/contract";
import { shareSelection } from "bloom-reader-shared/dist/books/sharing";
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import {
    FunctionComponent,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import { FormattedMessage, IntlShape, useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { showToast } from "../../api/showToast";
import { playArrivalSound } from "../arrivalSound";
import { MessageDialog } from "../MessageDialog";
import { BloomReaderAppBar } from "./AppBar";
import BookListItem from "./BookListItem";
import { DeleteDialog } from "./DeleteDialog";
import { DownloadBar } from "./DownloadBar";
import { SelectionAppBar } from "./SelectionAppBar";
import { ShareBooksDialog } from "./ShareBooksDialog";
import { ShelfAppBar } from "./ShelfAppBar";
import { ShelfListItem } from "./ShelfListItem";
import { useLongPress } from "./useLongPress";
import { useShelfPath } from "./useShelfPath";
import { ReaderFrame } from "../ReaderFrame";

/** A key for a row. A shelf's id comes from its file and a book's from the backend, so the two could be equal. */
function itemKey(item: BookOrShelf): string {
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

const BLOOM_PLAYER_PATH = `./bloom-player/bloomplayer.htm`;

// SPIKE (player frame): the URL of Bloom Player showing the unpacked book, which opens in a frame over the book list.
function bloomPlayerUrl(bookIndexUrl: string): string {
    // The query params that come after the "?" in a bloomPlayer URL
    const queryParams: Record<string, string> = {
        url: bookIndexUrl,
        centerVertically: "true",
        showBackButton: "true",
        // SPIKE (player frame): in a frame, Bloom Player would otherwise show "more" (an ellipsis) in place of the arrow.
        backButtonIcon: "arrow",
        allowToggleAppBar: "true",
        initiallyShowAppBar: "false",
        hideFullScreenButton: "true",
        independent: "false",
        // host=bloomreader is the value that the existing Bloom Reader sends, so bloom-player names this app "Bloom Reader" too.
        // Analytics tell the two apps apart by the app id (org.sil.bloom.reader.preview for this app), which every event
        // that the app forwards from bloom-player carries in its context.
        host: "bloomreader",
    };
    // Additional params that might possibly be useful, or might not
    // &useOriginalPageSize=true&lang=en

    const queryParamsString = Object.entries(queryParams)
        .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
        .join("&");

    const readUri = `${BLOOM_PLAYER_PATH}?${queryParamsString}`;
    console.info("Read uri: " + readUri);
    return readUri;
}

/** Stops the bundle that the backend is writing to share, if any. */
function stopBundle() {
    backend()
        .methods.cancelShareBundle()
        .catch((e) => console.warn("Could not cancel sharing.", e));
}

/** Tells the native host, so that Android's Back button ends the selection instead of leaving the app. */
function reportSelecting(selecting: boolean) {
    backend()
        .methods.setSelecting({ selecting })
        .catch((e) => console.warn("Could not report the selection.", e));
}

/** Tells the native host, so that Android's Back button goes to the shelf's parent instead of leaving the app. */
function reportShelfOpen(open: boolean) {
    backend()
        .methods.setShelfOpen({ open })
        .catch((e) => console.warn("Could not report the shelf.", e));
}

// TODO: This class needs to be renamed.
export const BookList: FunctionComponent = () => {
    const intl = useIntl();
    // The keys (see itemKey) of the selected books and shelves. As in the existing Bloom Reader, a long press starts the
    // selection, and while it lasts a tap adds or removes an item.
    const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
    const selecting = selectedKeys.length > 0;
    // The book or shelf that the "Delete from device?" dialog asks about, while it is open.
    const [itemToDelete, setItemToDelete] = useState<BookOrShelf>();
    // Whether a bundle is being written to share, while the dialog with Cancel shows.
    const [sharingBundle, setSharingBundle] = useState(false);
    // The request for that bundle: a new object for each, so that one that ends after Cancel neither closes the dialog
    // of a later one nor stops its bundle. A ref, because only the request's own callbacks read it.
    const bundleRequest = useRef<object | undefined>(undefined);
    const setBundleRequest = (request: object | undefined) => {
        bundleRequest.current = request;
        setSharingBundle(request !== undefined);
    };

    const [bookCollection, setBookCollection] = useState<BookCollection>(
        emptyBookCollection()
    );

    // // TODO: This is way too small in Landscape mode. not sure why.
    // const headerImageHeight =
    //     useHeaderHeight() - Constants.statusBarHeight - Spacing.Small;

    // const bloomContext = React.useContext(BloomContext);

    // React.useEffect(() => {
    //     const syncCollectionAsync = async () => {
    //         if (route.params.shelf === undefined) {
    //             // This is the root BookList
    //             // // Sync collection with actual contents of public book folders
    //             // const updatedCollection = await syncCollectionAndFetch();
    //             // bloomContext.setBookCollection(updatedCollection);
    //             // // Having a file shared with us results in a new instance of our app,
    //             // // so we can check for imports in componentDidMount()
    //             // await checkForBooksToImport();

    //             await initRootCollection();
    //             // BRAnalytics.screenView("Main");
    //         } else {
    //             // BRAnalytics.screenView("Shelf", displayName(shelf));
    //         }
    //         setFullyLoaded(true);
    //     };
    //     syncCollectionAsync();
    // }, [route.params.shelf]);

    // const checkForBooksToImport = async () => {
    //     const updatedCollection =
    //         await ImportBookModule.checkForBooksToImport();
    //     if (updatedCollection) {
    //         bloomContext.setBookCollection(updatedCollection);
    //         if (updatedCollection.newBook) openBook(updatedCollection.newBook);
    //     }
    // };


    const openBook = async (book: Book) => {
        // navigation.navigate("BookReader", {
        //     bookUrl: book.filepath,
        // });

        let url: string;
        try {
            ({ url } = await backend().methods.openBook({
                bookId: book.id,
            }));
        } catch (e) {
            // The book list stays, with one message.
            console.warn("Could not open the book.", e);
            showToast(intl.formatMessage({ id: "failed_to_open_book" }));
            return;
        }

        setReaderUrl(bloomPlayerUrl(url));
    };
    // SPIKE (player frame): the book open in Bloom Player's frame, if any.
    const [readerUrl, setReaderUrl] = useState<string>();
    const closeReader = useCallback(() => setReaderUrl(undefined), []);

    // The shelves opened, from the top level down. Only the part whose shelves the collection has counts, so a shelf
    // that is deleted or has not arrived yet shows its parent, without losing the path before the collection comes.
    const { path: shelfPath, setPath: setShelfPath } = useShelfPath();
    const openShelves = useMemo(() => {
        const shelves: Shelf[] = [];
        for (const id of shelfPath) {
            const shelf = bookCollection.shelves.find((s) => s.id === id);
            if (!shelf) break;
            shelves.push(shelf);
        }
        return shelves;
    }, [shelfPath, bookCollection.shelves]);
    const currentShelf = openShelves[openShelves.length - 1];

    const openShelf = (shelf: Shelf) => {
        setShelfPath([...openShelves.map((s) => s.id), shelf.id]);
        window.scrollTo({ top: 0 });
    };
    // Goes to the parent of the shelf shown: the shelf that holds it, or the top level.
    const closeShelf = useCallback(() => {
        setShelfPath(openShelves.slice(0, -1).map((s) => s.id));
        window.scrollTo({ top: 0 });
    }, [openShelves, setShelfPath]);

    const list = useMemo(
        () => sortedListForShelf(currentShelf, bookCollection),
        [currentShelf, bookCollection]
    );

    // An effect, because the book collection lives in the backend, outside React: the list asks for it once when it
    // appears, and listens for changes until it goes away.
    useMountEffect(() => {
        // On startup, let the backend know that we want to know the current book collection.
        // (The backend could notify us automatically when the book collection changes,
        // but the collection being initialized would happen prior to this code in web-land being ready,
        // so we should explicitly request the collection the first time we're ready)
        backend()
            .methods.getBookCollection()
            .then(setBookCollection)
            .catch((e) => console.warn("Could not get the books.", e));

        // Also subscribe to notifications whenever the book collection changes
        return backend().on("collectionChanged", setBookCollection);
    });

    // The item that arrived last, which stays highlighted until another arrives, as in the existing Bloom Reader.
    // A new object for each arrival, so that an item that arrives again renders, and scrolls, again.
    const [arrival, setArrival] = useState<{ key: string }>();
    const highlightedKey = arrival?.key;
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
            .catch((e) => console.warn("Could not open a file.", e));
    }, [showImport]);

    const importReceivedFile = useCallback(() => {
        backend()
            .methods.importReceivedFile()
            .then(showImport)
            .catch((e) => console.warn("Could not add a file.", e));
    }, [showImport]);

    // A file that another app sent may have arrived before the list loaded, so the list asks for one as it starts.
    useMountEffect(importReceivedFile);

    const takeArrivedBook = useCallback(() => {
        backend()
            .methods.takeArrivedBook()
            .then(showImport)
            .catch((e) => console.warn("Could not check for books from the Bloom folder.", e));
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

    // Whether the offer to add the books in the existing Bloom Reader's Bloom folder shows, as it does once, on the
    // app's first run, when that folder exists and the app may not read it (see the contract's `takeFirstRunOffer`).
    const [offeringBloomFolder, setOfferingBloomFolder] = useState(false);
    // An effect, because the backend keeps whether the app has run before.
    useMountEffect(() => {
        backend()
            .methods.takeFirstRunOffer()
            .then(({ offer }) => setOfferingBloomFolder(offer))
            .catch((e) => console.warn("Could not check for the Bloom folder.", e));
    });
    const acceptBloomFolderOffer = () => {
        setOfferingBloomFolder(false);
        backend()
            .methods.importLostBooks({ pickFolder: true })
            .then(showLostBooks)
            .catch((e) => console.warn("Could not search for lost books.", e));
    };

    // An effect, because the downloads and the files that other apps send arrive in the backend, outside React. It
    // subscribes again when the UI language changes, because the messages that it shows are in that language.
    // DownloadBar shows how the downloads go.
    useEffect(() => {
        const client = backend();
        const unsubscribe = [
            client.on("downloadDone", ({ item }) => arrive(item)),
            client.on("downloadFailed", () =>
                showToast(
                    intl.formatMessage({ id: "app.bookList.downloadFailed" })
                )
            ),
            client.on("fileReceived", importReceivedFile),
            client.on("oldBloomFolderBooksAdded", takeArrivedBook),
        ];
        return () => unsubscribe.forEach((stop) => stop());
    }, [intl, arrive, importReceivedFile, takeArrivedBook]);

    // An effect, because it scrolls the page, outside React. A book that is new to the list arrives in the collection
    // after its downloadDone, so this waits for its row, which may be on a shelf that the user opens later.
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

    // Starting or ending a selection also ends the highlight of the book that arrived last, as in the existing Bloom
    // Reader.
    const startSelection = (key: string) => {
        setSelectedKeys([key]);
        setArrival(undefined);
    };
    // It only sets state, so the Back listener below can keep the first copy.
    const endSelection = useCallback(() => {
        setSelectedKeys([]);
        setArrival(undefined);
    }, []);
    const toggleSelected = (key: string) => {
        if (!selectedKeys.includes(key)) setSelectedKeys([...selectedKeys, key]);
        else if (selectedKeys.length > 1)
            setSelectedKeys(selectedKeys.filter((k) => k !== key));
        else endSelection();
    };
    // A long press on a selected item does nothing, and on another item adds it.
    const longPress = (key: string) => {
        if (!selecting) startSelection(key);
        else if (!selectedKeys.includes(key))
            setSelectedKeys([...selectedKeys, key]);
    };

    // The selected books and shelves, in the order that they were selected.
    const selectedItems = selectedKeys.flatMap((key) => list.filter((item) => itemKey(item) === key));
    const selectedItem = selectedItems.length === 1 ? selectedItems[0] : undefined;

    // Share ends the selection, as in the existing Bloom Reader. One book is shared as its file, and anything else as
    // a bundle, with a dialog while it is written.
    const share = () => {
        endSelection();
        const toShare = shareSelection(selectedItems, bookCollection);
        if (toShare.kind === "book") {
            backend()
                .methods.shareBook({
                    bookId: toShare.book.id,
                    dialogTitle: intl.formatMessage({ id: "shareBook" }, { 1: toShare.book.title }),
                })
                .catch((e) => console.warn("Could not share the book.", e));
            return;
        }
        const request = {};
        setBundleRequest(request);
        backend()
            .methods.shareBundle({
                bookIds: toShare.bookIds,
                shelfIds: toShare.shelfIds,
                dialogTitle: intl.formatMessage({ id: "share_books_via" }),
            })
            .catch((e) => {
                console.warn("Could not share the books.", e);
                if (bundleRequest.current !== request) return;
                showToast(intl.formatMessage({ id: "failed_to_share_books" }));
                // A request that timed out leaves the backend writing, so it is stopped, lest the share sheet show later.
                stopBundle();
            })
            .finally(() => {
                if (bundleRequest.current === request) setBundleRequest(undefined);
            });
    };
    const cancelSharing = () => {
        setBundleRequest(undefined);
        stopBundle();
    };

    // An effect, because the native host is outside React. On mount it says that nothing is selected, which clears
    // what the host was told by the book list's last page. While a bundle is written, the host is told that books are
    // selected too, so that Back cancels it.
    useEffect(
        () => reportSelecting(selecting || sharingBundle || offeringBloomFolder),
        [selecting, sharingBundle, offeringBloomFolder]
    );

    // An effect, because Back is pressed in the native host, outside React. It subscribes again when a dialog opens
    // or closes, because Back then closes the dialog and leaves the selection, as Back does in the existing Bloom Reader.
    useEffect(
        () =>
            backend().on("endSelection", () => {
                if (sharingBundle) cancelSharing();
                else if (itemToDelete) setItemToDelete(undefined);
                else if (offeringBloomFolder) setOfferingBloomFolder(false);
                else endSelection();
            }),
        [itemToDelete, endSelection, sharingBundle, cancelSharing, offeringBloomFolder]
    );

    // An effect, because the native host is outside React. On mount it says whether the page that loaded shows a shelf.
    const shelfOpen = currentShelf !== undefined;
    useEffect(() => reportShelfOpen(shelfOpen), [shelfOpen]);

    // An effect, because Back is pressed in the native host, outside React. The host sends closeShelf only when no
    // selection or dialog is open.
    useEffect(() => backend().on("closeShelf", closeShelf), [closeShelf]);

    const deleteItem = (item: BookOrShelf) => {
        setItemToDelete(undefined);
        endSelection();
        // The list loses the item when the backend sends collectionChanged.
        const deleted = isShelf(item)
            ? backend().methods.deleteShelf({ shelfId: item.id })
            : backend().methods.deleteBook({ bookId: item.id });
        deleted.catch((e) => console.warn("Could not delete it.", e));
    };

    const longPressHandlers = useLongPress();

    const booksJsx = list.map((item) => {
        const key = itemKey(item);
        const isSelected = selectedKeys.includes(key);
        const isHighlighted = key === highlightedKey;
        return (
            <div
                key={key}
                data-item-key={key}
                css={css`
                    // A long press would otherwise select the title's text.
                    user-select: none;
                    -webkit-touch-callout: none;
                `}
                {...longPressHandlers(
                    () => longPress(key),
                    () => {
                        if (selecting) toggleSelected(key);
                        else if (isShelf(item)) openShelf(item);
                        else openBook(item);
                    }
                )}
            >
                {isShelf(item) ? (
                    <ShelfListItem
                        shelf={item}
                        isSelected={isSelected}
                        isHighlighted={isHighlighted}
                    />
                ) : (
                    <BookListItem
                        book={item}
                        isSelected={isSelected}
                        isHighlighted={isHighlighted}
                    />
                )}
            </div>
        );
    });

    // const host = "https://bloomlibrary.org";
    const host = "https://alpha.bloomlibrary.org";
    // const host = "https://dev-alpha.bloomlibrary.org";
    const libraryUrl = host + "/app-hosted-v1/langs";

    return (
        <>
            <div
                ref={listRef}
                // A tap on the list's own background, outside the rows, ends the selection.
                onClick={(e) => {
                    if (selecting && e.target === e.currentTarget) endSelection();
                }}
                css={css`
                    min-height: 100vh;
                `}
            >
                {selecting ? (
                    <SelectionAppBar
                        onClose={endSelection}
                        onShare={share}
                        // As in the existing Bloom Reader, Delete is offered only while one item is selected.
                        onDelete={
                            selectedItem
                                ? () => setItemToDelete(selectedItem)
                                : undefined
                        }
                    />
                ) : currentShelf ? (
                    <ShelfAppBar shelf={currentShelf} onBack={closeShelf} />
                ) : (
                    <BloomReaderAppBar
                        onOpenFile={openFileFromDevice}
                        onWifiBookReceived={announce}
                        onLostBooks={showLostBooks}
                    />
                )}
                {booksJsx}
                <div
                    css={css`
                        padding: 6px;
                    `}
                >
                    <Button
                        variant="outlined"
                        fullWidth
                        onClick={() => {
                            window.location.href = libraryUrl;
                        }}
                        css={css`
                            text-transform: unset; // Prevent MUI from making it all caps
                        `}
                        startIcon={<SearchIcon />}
                    >
                        <FormattedMessage id="get_more_books" />
                    </Button>
                </div>
                <DownloadBar />
            </div>

            {readerUrl && <ReaderFrame url={readerUrl} onClose={closeReader} />}
            {sharingBundle && <ShareBooksDialog onCancel={cancelSharing} />}
            {offeringBloomFolder && (
                // The existing Bloom Reader's "Check for Lost Books" entry, which asks for the Bloom folder with this
                // text when it is tapped.
                <MessageDialog
                    title={intl.formatMessage({ id: "show_books_in_old_bloom_folder" })}
                    message={intl.formatMessage({ id: "request_bloom_permission_lost" })}
                    onOk={acceptBloomFolderOffer}
                    onCancel={() => setOfferingBloomFolder(false)}
                />
            )}
            {itemToDelete && (
                <DeleteDialog
                    item={itemToDelete}
                    itemCount={
                        isShelf(itemToDelete)
                            ? recursiveListForShelf(itemToDelete, bookCollection)
                                  .length
                            : 1
                    }
                    onCancel={() => setItemToDelete(undefined)}
                    onDelete={() => deleteItem(itemToDelete)}
                />
            )}
        </>
    );
};
