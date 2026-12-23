/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import Button from "@mui/material/Button";

import SearchIcon from "@mui/icons-material/Search";
import {
    BookCollection,
    emptyBookCollection,
} from "bloom-reader-shared/models/BookCollection";
import {
    BookOrShelf,
    Shelf,
    isShelf,
    recursiveListForShelf,
    sortedListForShelf,
} from "bloom-reader-shared/models/BookOrShelf";
import type { AppFeature, LostBooks, MethodResult } from "bloom-reader-shared/bridge/contract";
import { BLOOM_PLAYER_PAGE } from "bloom-reader-shared/toBackend/bloomPlayerMessages";
import { useMountEffect } from "bloom-reader-shared/util/useMountEffect";
import { FunctionComponent, useCallback, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { FormattedMessage, useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { showMessage } from "../../api/userMessages";
import { reportHandlesBack, useBackHandler } from "../../api/useBackHandler";
import { warn } from "../../api/warn";
import { AppBarWithDrawer } from "../Drawer/AppBarWithDrawer";
import { LostBooksRow } from "./LostBooksRow";
import { useOldBloomFolder } from "./useOldBloomFolder";
import { SdCardRow } from "./SdCardRow";
import { StartFolderRequest } from "./StartFolderRequest";
import { ReaderFrame } from "../ReaderFrame";
import BookListItem from "./BookListItem";
import { DeleteDialog } from "./DeleteDialog";
import { DownloadBar } from "./DownloadBar";
import { SelectionAppBar } from "./SelectionAppBar";
import { ShareBooksDialog } from "./ShareBooksDialog";
import { ShelfAppBar } from "./ShelfAppBar";
import { ShelfListItem } from "./ShelfListItem";
import { itemKey, useArrivals } from "./useArrivals";
import { useLongPress } from "./useLongPress";
import { useShareSelection } from "./useShareSelection";


/** Makes a function that each start of some work calls, and that gives whether that start is still the last one. */
function lastStarted() {
    let starts = 0;
    return () => {
        const start = ++starts;
        return () => start === starts;
    };
}

// The URL of Bloom Player showing the unpacked book.
// `inWindow` is the contract's openBook's: on a desktop, Bloom Player's app bar shows from the start and has a
// full-screen button, as in BloomPUB Viewer; on a phone the book fills the screen, as in the existing Bloom Reader.
function bloomPlayerUrl(bookIndexUrl: string, inWindow = false): string {
    // The query params that come after the "?" in a bloomPlayer URL
    const queryParams: Record<string, string> = {
        url: bookIndexUrl,
        centerVertically: "true",
        showBackButton: "true",
        // In a frame, Bloom Player would otherwise show "more" (an ellipsis) in place of the back arrow.
        backButtonIcon: "arrow",
        allowToggleAppBar: "true",
        initiallyShowAppBar: String(inWindow),
        hideFullScreenButton: String(!inWindow),
        independent: "false",
        // host=bloomreader is the value that the existing Bloom Reader sends, so bloom-player names this app "Bloom Reader" too.
        // Analytics tell the two apps apart by the app id (org.sil.bloom.reader.preview for this app), which every event
        // that the app forwards from bloom-player carries in its context.
        host: "bloomreader",
    };

    const queryParamsString = Object.entries(queryParams)
        .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
        .join("&");

    const readUri = `./${BLOOM_PLAYER_PAGE}?${queryParamsString}`;
    console.info("Read uri: " + readUri);
    return readUri;
}

export const BookList: FunctionComponent = () => {
    const intl = useIntl();
    // The keys (see itemKey) of the selected books and shelves. As in the existing Bloom Reader, a long press starts the
    // selection, and while it lasts a tap adds or removes an item.
    const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
    const selecting = selectedKeys.length > 0;
    // The book or shelf that the "Delete from device?" dialog asks about, while it is open.
    const [itemToDelete, setItemToDelete] = useState<BookOrShelf>();

    const [bookCollection, setBookCollection] = useState<BookCollection>(
        emptyBookCollection()
    );

    // The book that Bloom Player shows over the list, while one is open.
    const [reader, setReader] = useState<{ bookId: string; url: string }>();

    // The shelves opened, from the top level down. Only the part whose shelves the collection has counts, so a shelf
    // that is deleted or has not arrived yet shows its parent, without losing the path before the collection comes.
    // The ids of the shelf shown and of the shelves that hold it, as the existing Bloom Reader stacks a ShelfActivity
    // for each, and where the list was scrolled when each opened, so that Back shows its parent as it was left.
    const [shelfPath, setShelfPath] = useState<{ id: string; parentScrollY: number }[]>([]);
    const openShelves = useMemo(() => {
        const shelves: Shelf[] = [];
        for (const { id } of shelfPath) {
            const shelf = bookCollection.shelves.find((s) => s.id === id);
            if (!shelf) break;
            shelves.push(shelf);
        }
        return shelves;
    }, [shelfPath, bookCollection.shelves]);
    const currentShelf = openShelves[openShelves.length - 1];
    // The shelves of a reopened book's path that the collection lacks, as when one was deleted, go when the book
    // closes, so that Back at the top level leaves the app.
    const closeReader = () => {
        setReader(undefined);
        setShelfPath((path) => path.slice(0, openShelves.length));
        backend().methods.bookClosed().catch(warn("Could not report that the book closed."));
    };

    // Whether a book is being unpacked, which takes a while for a large one. Until it shows, the list
    // opens nothing else and selects nothing, so that no other book, shelf or library shows with it, and no book is
    // deleted while it is unpacked.
    const [openingBook, setOpeningBook] = useState(false);
    // A file that the user opens may ask for its book while another is unpacked. The last book asked for shows.
    const [startOpening] = useState(lastStarted);
    // The shelves shown under the book go with it, so that the book comes back over them (see takeBookToReopen).
    const openBook = async (bookId: string, shelfIds = openShelves.map((shelf) => shelf.id)) => {
        const isLast = startOpening();
        setOpeningBook(true);
        let opened: MethodResult<"openBook">;
        try {
            opened = await backend().methods.openBook({ bookId, shelfIds });
        } catch (e) {
            if (!isLast()) return;
            // The book list stays, with one message.
            console.warn("Could not open the book.", e);
            showMessage(intl.formatMessage({ id: "failed_to_open_book" }));
            return;
        } finally {
            if (isLast()) setOpeningBook(false);
        }

        if (isLast()) setReader({ bookId, url: bloomPlayerUrl(opened.url, opened.inWindow) });
    };

    const openShelf = (shelf: Shelf) => {
        setShelfPath([...shelfPath.slice(0, openShelves.length), { id: shelf.id, parentScrollY: window.scrollY }]);
        window.scrollTo({ top: 0 });
    };
    // Goes to the parent of the shelf shown: the shelf that holds it, or the top level, scrolled as it was left.
    const closeShelf = useCallback(() => {
        const shown = shelfPath[openShelves.length - 1];
        // The parent's rows must be in the page before it can scroll back to them.
        flushSync(() => setShelfPath(shelfPath.slice(0, Math.max(openShelves.length - 1, 0))));
        window.scrollTo({ top: shown?.parentScrollY ?? 0 });
    }, [shelfPath, openShelves.length]);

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
            .catch(warn("Could not get the books."));

        // Also subscribe to notifications whenever the book collection changes
        return backend().on("collectionChanged", setBookCollection);
    });

    // An effect, because the book to reopen is known only to the backend, which learns as the app starts whether Android
    // brought the app back after ending its process: the list asks once when it appears. The book opens over the shelves
    // that were open under it, so that Back shows them, as Android recreates the existing Bloom Reader's shelf screens.
    // A tap before the answer comes wins over the book.
    useMountEffect(() => {
        let tapped = false;
        const onTap = () => (tapped = true);
        window.addEventListener("click", onTap, true);
        backend()
            .methods.takeBookToReopen()
            .then(({ bookId, shelfIds }) => {
                if (!bookId || tapped) return;
                setShelfPath(shelfIds.map((id) => ({ id, parentScrollY: 0 })));
                openBook(bookId, shelfIds);
            })
            .catch(warn("Could not ask for the book to open again."))
            .finally(() => window.removeEventListener("click", onTap, true));
    });

    const { highlightedKey, endHighlight, listRef, announce, downloadAdded, openFileFromDevice, showLostBooks } =
        useArrivals(list, reader !== undefined, openBook, closeReader);
    // Whether the backend can share books. Until it says so, a selection offers no Share.
    const [features, setFeatures] = useState<AppFeature[]>([]);
    // An effect, because what the backend can do is known only to it, outside React.
    useMountEffect(() => {
        backend()
            .methods.getAppVersion()
            .then((app) => setFeatures(app.features))
            .catch(warn("Could not get the app's features."));
    });
    const { sharingBundle, share, cancelSharing } = useShareSelection(bookCollection);
    // A search for lost books may have given the app the Bloom folder, which ends "Check for Lost Books".
    const [bloomFolder, checkBloomFolder] = useOldBloomFolder();
    const lostBooksSearched = (result: LostBooks) => {
        showLostBooks(result);
        checkBloomFolder();
    };

    // Starting or ending a selection also ends the highlight of the book that arrived last, as in the existing Bloom
    // Reader.
    const startSelection = (key: string) => {
        setSelectedKeys([key]);
        endHighlight();
    };
    const endSelection = useCallback(() => {
        setSelectedKeys([]);
        endHighlight();
    }, [endHighlight]);
    const toggleSelected = (key: string) => {
        if (!selectedKeys.includes(key)) setSelectedKeys([...selectedKeys, key]);
        else if (selectedKeys.length > 1)
            setSelectedKeys(selectedKeys.filter((k) => k !== key));
        else endSelection();
    };
    // A long press on a selected item does nothing, and on another item adds it.
    const longPress = (key: string) => {
        if (openingBook) return;
        if (!selecting) startSelection(key);
        else if (!selectedKeys.includes(key))
            setSelectedKeys([...selectedKeys, key]);
    };

    // The selected books and shelves, in the order that they were selected.
    const selectedItems = selectedKeys.flatMap((key) => list.filter((item) => itemKey(item) === key));
    const selectedItem = selectedItems.length === 1 ? selectedItems[0] : undefined;

    // Android's Back button closes the highest of these (see the layers in useBackHandler.ts), as in the existing Bloom
    // Reader: a dialog before the selection under it, and the selection before the shelf that it is on, whose parent
    // Back then shows. The drawer, the open book and the bundle being shared register themselves.
    useMountEffect(reportHandlesBack);
    // Active from when the path is set, before the collection has the shelves, so that Back also closes a path whose
    // shelves have not come yet.
    useBackHandler("shelf", shelfPath.length > 0, closeShelf);
    useBackHandler("selection", selecting, endSelection);
    useBackHandler("dialog", itemToDelete !== undefined, () => setItemToDelete(undefined));

    const deleteItem = (item: BookOrShelf) => {
        setItemToDelete(undefined);
        endSelection();
        // The list loses the item when the backend sends collectionChanged.
        const deleted = isShelf(item)
            ? backend().methods.deleteShelf({ shelfId: item.id })
            : backend().methods.deleteBook({ bookId: item.id });
        deleted.catch(warn("Could not delete it."));
    };

    const openItem = (item: BookOrShelf) => {
        if (openingBook) return;
        if (isShelf(item)) openShelf(item);
        else openBook(item.id);
    };

    const openLibrary = () => {
        if (openingBook) return;
        backend().methods.openLibrary().catch(warn("Could not open Bloom Library."));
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
                    () => (selecting ? toggleSelected(key) : openItem(item))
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

    return (
        <>
            <div
                ref={listRef}
                // While a book covers the list, screen readers and Maestro must not reach the list underneath. Not
                // `inert` or `visibility: hidden`: in Android's WebView either also keeps Bloom Player's frame out of the
                // accessibility tree.
                aria-hidden={reader !== undefined}
                css={css`
                    min-height: 100vh;
                `}
            >
                {selecting ? (
                    <SelectionAppBar
                        onClose={endSelection}
                        // Share ends the selection, as in the existing Bloom Reader.
                        onShare={
                            features.includes("shareBooks")
                                ? () => {
                                      endSelection();
                                      share(selectedItems);
                                  }
                                : undefined
                        }
                        // As in the existing Bloom Reader, Delete is offered only while one item is selected, and not for
                        // one on an SD card.
                        onDelete={
                            selectedItem && !selectedItem.readInPlace
                                ? () => setItemToDelete(selectedItem)
                                : undefined
                        }
                    />
                ) : currentShelf ? (
                    <ShelfAppBar shelf={currentShelf} onBack={closeShelf} />
                ) : (
                    // The drawer is in the page only at the top level, with nothing selected, as in the existing Bloom
                    // Reader.
                    <AppBarWithDrawer
                        onOpenFile={openFileFromDevice}
                        onWifiBookReceived={announce}
                        onLostBooks={lostBooksSearched}
                    />
                )}
                {/* Before the books and shelves, at the top level only, as in the existing Bloom Reader. */}
                {!currentShelf && bloomFolder?.exists && !bloomFolder.hasAccess && (
                    <LostBooksRow onLostBooks={lostBooksSearched} />
                )}
                {!currentShelf && <SdCardRow />}
                {booksJsx}
                <div
                    css={css`
                        padding: 6px;
                    `}
                >
                    <Button
                        variant="outlined"
                        fullWidth
                        onClick={openLibrary}
                        css={css`
                            // The existing Bloom Reader's red_border drawable, and its padding.
                            &,
                            &:hover {
                                border: 1px solid #d65649;
                            }
                            border-radius: 7px;
                            padding: 6px 6px 6px 12px;
                        `}
                        startIcon={<SearchIcon />}
                    >
                        <FormattedMessage id="get_more_books" />
                    </Button>
                </div>
                <DownloadBar
                    onAdded={downloadAdded}
                    onReadNow={openItem}
                    reading={reader !== undefined}
                />
            </div>

            {reader && <ReaderFrame key={reader.bookId} url={reader.url} onClose={closeReader} />}
            {sharingBundle && <ShareBooksDialog onCancel={cancelSharing} />}
            {bloomFolder && (
                <StartFolderRequest needed={bloomFolder.neededForStatsId} onLostBooks={lostBooksSearched} />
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
