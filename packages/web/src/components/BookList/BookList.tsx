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
    isShelf,
    recursiveListForShelf,
    sortedListForShelf,
} from "bloom-reader-shared/dist/models/BookOrShelf";
import { BLOOM_PLAYER_PAGE } from "bloom-reader-shared/dist/toBackend/bloomPlayerMessages";
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import { FunctionComponent, useCallback, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { FormattedMessage, useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { showMessage } from "../../api/userMessages";
import { reportHandlesBack, useBackHandler } from "../../api/useBackHandler";
import { warn } from "../../api/warn";
import { AppBarWithDrawer } from "../Drawer/AppBarWithDrawer";
import { MessageDialog } from "../MessageDialog";
import { UseThisFolderPicture } from "../UseThisFolderPicture";
import { SdCardRow } from "./SdCardRow";
import { StatsFolderRequest } from "./StatsFolderRequest";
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


// The URL of Bloom Player showing the unpacked book.
function bloomPlayerUrl(bookIndexUrl: string): string {
    // The query params that come after the "?" in a bloomPlayer URL
    const queryParams: Record<string, string> = {
        url: bookIndexUrl,
        centerVertically: "true",
        showBackButton: "true",
        // In a frame, Bloom Player would otherwise show "more" (an ellipsis) in place of the back arrow.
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

    const queryParamsString = Object.entries(queryParams)
        .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
        .join("&");

    const readUri = `./${BLOOM_PLAYER_PAGE}?${queryParamsString}`;
    console.info("Read uri: " + readUri);
    return readUri;
}

const libraryUrl = "https://alpha.bloomlibrary.org/app-hosted-v1/langs";

// TODO: This class needs to be renamed.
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
    const closeReader = useCallback(() => {
        setReader(undefined);
        backend().methods.bookClosed().catch(warn("Could not report that the book closed."));
    }, []);

    const openBook = async (book: Book) => {
        let url: string;
        try {
            ({ url } = await backend().methods.openBook({
                bookId: book.id,
            }));
        } catch (e) {
            // The book list stays, with one message.
            console.warn("Could not open the book.", e);
            showMessage(intl.formatMessage({ id: "failed_to_open_book" }));
            return;
        }

        setReader({ bookId: book.id, url: bloomPlayerUrl(url) });
    };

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

    const openShelf = (shelf: Shelf) => {
        setShelfPath([...shelfPath.slice(0, openShelves.length), { id: shelf.id, parentScrollY: window.scrollY }]);
        window.scrollTo({ top: 0 });
    };
    // Goes to the parent of the shelf shown: the shelf that holds it, or the top level, scrolled as it was left.
    const closeShelf = useCallback(() => {
        const shown = shelfPath[openShelves.length - 1];
        // The parent's rows must be in the page before it can scroll back to them.
        flushSync(() => setShelfPath(shelfPath.slice(0, openShelves.length - 1)));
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

    const { highlightedKey, endHighlight, listRef, announce, openFileFromDevice, showLostBooks } =
        useArrivals(list, reader !== undefined);
    // An effect, because the downloads run in the backend, outside React, which holds back their events until the page
    // listens (see the contract's `listenToDownloads`). It comes after useArrivals, and after DownloadBar's own effect
    // (a child's effects run first), so that both listen for `downloadsChanged` before the backend sends what it held.
    useMountEffect(() => {
        backend()
            .methods.listenToDownloads()
            .catch(warn("Could not listen for the downloads."));
    });
    const { sharingBundle, share, cancelSharing } = useShareSelection(bookCollection);

    // The offer to add the books in the existing Bloom Reader's Bloom folder, which shows once, on the app's first run,
    // when that folder exists and the app may not read it (see the contract's `takeFirstRunOffer`). The request for
    // the folder for the Stats ID waits until the offer is done, so that the two never show together and the folder
    // picker opens once; a folder granted here leaves that request nothing to ask.
    // "pending" while the backend is asked whether to offer, and while the search that the offer started runs.
    const [firstRunOffer, setFirstRunOffer] = useState<"pending" | "offering" | "done">("pending");
    // An effect, because the backend keeps whether the app has run before.
    useMountEffect(() => {
        backend()
            .methods.takeFirstRunOffer()
            .then(({ offer }) => setFirstRunOffer(offer ? "offering" : "done"))
            .catch((e) => {
                setFirstRunOffer("done");
                warn("Could not check for the Bloom folder.")(e);
            });
    });
    const offeringBloomFolder = firstRunOffer === "offering";
    const endFirstRunOffer = () => setFirstRunOffer("done");
    const acceptBloomFolderOffer = () => {
        setFirstRunOffer("pending");
        backend()
            .methods.importLostBooks({ pickFolder: true })
            .then(showLostBooks)
            .catch(warn("Could not search for lost books."))
            .finally(endFirstRunOffer);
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
        if (!selecting) startSelection(key);
        else if (!selectedKeys.includes(key))
            setSelectedKeys([...selectedKeys, key]);
    };

    // The selected books and shelves, in the order that they were selected.
    const selectedItems = selectedKeys.flatMap((key) => list.filter((item) => itemKey(item) === key));
    const selectedItem = selectedItems.length === 1 ? selectedItems[0] : undefined;

    // Android's Back button closes the newest of these, as in the existing Bloom Reader: a dialog before the selection
    // under it, and the selection before the shelf that it is on, whose parent Back then shows. The drawer and the
    // bundle being shared register themselves.
    useMountEffect(reportHandlesBack);
    useBackHandler(currentShelf !== undefined, closeShelf);
    useBackHandler(selecting, endSelection);
    useBackHandler(itemToDelete !== undefined, () => setItemToDelete(undefined));
    useBackHandler(offeringBloomFolder, endFirstRunOffer);

    const deleteItem = (item: BookOrShelf) => {
        setItemToDelete(undefined);
        endSelection();
        // The list loses the item when the backend sends collectionChanged.
        const deleted = isShelf(item)
            ? backend().methods.deleteShelf({ shelfId: item.id })
            : backend().methods.deleteBook({ bookId: item.id });
        deleted.catch(warn("Could not delete it."));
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

    return (
        <>
            <div
                ref={listRef}
                // A tap on the list's own background, outside the rows, ends the selection.
                onClick={(e) => {
                    if (selecting && e.target === e.currentTarget) endSelection();
                }}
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
                        onShare={() => {
                            endSelection();
                            share(selectedItems);
                        }}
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
                        onLostBooks={showLostBooks}
                    />
                )}
                {/* As in the existing Bloom Reader, first in the list, and at the top level only. */}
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
                        onClick={() => {
                            window.location.href = libraryUrl;
                        }}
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
                    onReadNow={(item) => (isShelf(item) ? openShelf(item) : openBook(item))}
                    reading={reader !== undefined}
                />
            </div>

            {reader && <ReaderFrame bookId={reader.bookId} url={reader.url} onClose={closeReader} />}
            {sharingBundle && <ShareBooksDialog onCancel={cancelSharing} />}
            {offeringBloomFolder && (
                // The existing Bloom Reader's "Check for Lost Books" entry, which asks for the Bloom folder with this
                // text when it is tapped.
                <MessageDialog
                    title={intl.formatMessage({ id: "show_books_in_old_bloom_folder" })}
                    message={intl.formatMessage({ id: "request_bloom_permission_lost" })}
                    onOk={acceptBloomFolderOffer}
                    onCancel={endFirstRunOffer}
                >
                    <UseThisFolderPicture />
                </MessageDialog>
            )}
            {firstRunOffer === "done" && <StatsFolderRequest onLostBooks={showLostBooks} />}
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
