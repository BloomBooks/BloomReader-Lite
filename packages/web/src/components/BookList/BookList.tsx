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
    sortedListForShelf,
} from "bloom-reader-shared/dist/models/BookOrShelf";
import { displayName } from "bloom-reader-shared/dist/models/BookOrShelf";
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import { FunctionComponent, useEffect, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { backend } from "../../api/backend";
import bookArrivalSound from "../../assets/bookarrival.mp3";
import { BloomReaderAppBar } from "./AppBar";
import BookListItem from "./BookListItem";
import { DeleteBookDialog } from "./DeleteBookDialog";
import { DownloadBar } from "./DownloadBar";
import { SelectionAppBar } from "./SelectionAppBar";
import { useLongPress } from "./useLongPress";

/** The sound that the existing Bloom Reader plays when a book arrives. */
function playArrivalSound() {
    new Audio(bookArrivalSound)
        .play()
        .catch((e) => console.warn("Could not play the arrival sound.", e));
}

function showToast(message: string) {
    backend()
        .methods.showToast({ message })
        .catch((e) => console.warn("Could not show a message.", e));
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

// Opens the unpacked book in Bloom Player, which replaces the book list.
function onBookUnpacked(bookIndexUrl: string) {
    // The query params that come after the "?" in a bloomPlayer URL
    const queryParams: Record<string, string> = {
        url: bookIndexUrl,
        centerVertically: "true",
        showBackButton: "true",
        allowToggleAppBar: "true",
        initiallyShowAppBar: "false",
        hideFullScreenButton: "true",
        independent: "false",
        // host=bloomreader is the value that the existing Bloom Reader sends, so bloom-player names this app "Bloom Reader" too.
        // Analytics tell the two apps apart by the app id (org.sil.bloom.reader.preview for this app) and by this app's own
        // analytics properties, once this app forwards bloom-player's analytics, which it does not do yet.
        host: "bloomreader",
    };
    // Additional params that might possibly be useful, or might not
    // &useOriginalPageSize=true&lang=en

    const queryParamsString = Object.entries(queryParams)
        .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
        .join("&");

    const readUri = `${BLOOM_PLAYER_PATH}?${queryParamsString}`;
    console.info("Read uri: " + readUri);

    window.location.href = readUri;
}

/** Tells the native host, so that Android's Back button ends the selection instead of leaving the app. */
function reportSelecting(selecting: boolean) {
    backend()
        .methods.setSelecting({ selecting })
        .catch((e) => console.warn("Could not report the selection.", e));
}
// TODO: This class needs to be renamed.
export const BookList: FunctionComponent = () => {
    // The ids of the selected books. As in the existing Bloom Reader, a long press starts the selection, and while it
    // lasts a tap adds or removes a book.
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const selecting = selectedIds.length > 0;
    // The book that the "Delete from device?" dialog asks about, while it is open.
    const [bookToDelete, setBookToDelete] = useState<Book>();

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

    const itemTouch = (item: BookOrShelf) => {
        if (selecting) {
            if (!isShelf(item)) toggleSelected(item);
        } else if (isShelf(item)) openShelf(item);
        else openBook(item);
    };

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
            // TODO: Inform the user that extracting the book failed and tell them what to try next.
            console.warn("Could not open the book.", e);
            return;
        }

        onBookUnpacked(url);
    };

    const openShelf = (shelf: Shelf) => {
        console.log("Got shelf: " + shelf);
        throw new Error("Not implemented");
        // navigation.push("BookList", {
        //     shelf: shelf,
        // });
    };

    const list = sortedListForShelf(
        // TODO: Set shelf
        // route.params.shelf,
        undefined,
        bookCollection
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

    const intl = useIntl();
    // The book that arrived last, which stays highlighted until another arrives, as in the existing Bloom Reader.
    // A new object for each arrival, so that a book that arrives again renders, and scrolls, again.
    const [arrival, setArrival] = useState<{ bookId: string }>();
    const highlightedBookId = arrival?.bookId;
    // The book to scroll to once its row is in the list. A ref, because the list scrolls to it once and shows nothing of it.
    const scrollToBookId = useRef<string | undefined>(undefined);
    const listRef = useRef<HTMLDivElement>(null);

    // An effect, because the downloads run in the backend, outside React. It subscribes again when the UI language
    // changes, because the messages that it shows are in that language. DownloadBar shows how the downloads go.
    useEffect(() => {
        const client = backend();
        const unsubscribe = [
            client.on("downloadDone", ({ book }) => {
                setArrival({ bookId: book.id });
                scrollToBookId.current = book.id;
                playArrivalSound();
                showToast(
                    intl.formatMessage(
                        { id: "app.bookList.bookAdded" },
                        { title: displayName(book) }
                    )
                );
            }),
            client.on("downloadFailed", () =>
                showToast(
                    intl.formatMessage({ id: "app.bookList.downloadFailed" })
                )
            ),
        ];
        return () => unsubscribe.forEach((stop) => stop());
    }, [intl]);

    // An effect, because it scrolls the page, outside React. A book that is new to the list arrives in the collection
    // after its downloadDone, so this waits for its row.
    useEffect(() => {
        const bookId = scrollToBookId.current;
        if (!bookId) return;
        const row = [
            ...(listRef.current?.querySelectorAll("[data-book-id]") ?? []),
        ].find((element) => element.getAttribute("data-book-id") === bookId);
        if (!row) return;
        scrollToBookId.current = undefined;
        scrollToTop(row);
    }, [arrival, bookCollection]);

    // Starting or ending a selection also ends the highlight of the book that arrived last, as in the existing Bloom
    // Reader.
    const startSelection = (book: Book) => {
        setSelectedIds([book.id]);
        setArrival(undefined);
        reportSelecting(true);
    };
    const endSelection = () => {
        setSelectedIds([]);
        setArrival(undefined);
        reportSelecting(false);
    };
    const toggleSelected = (book: Book) => {
        if (!selectedIds.includes(book.id))
            setSelectedIds([...selectedIds, book.id]);
        else if (selectedIds.length > 1)
            setSelectedIds(selectedIds.filter((id) => id !== book.id));
        else endSelection();
    };
    // A long press on a selected book does nothing, and on another book adds it.
    const longPress = (book: Book) => {
        if (!selecting) startSelection(book);
        else if (!selectedIds.includes(book.id)) toggleSelected(book);
    };

    // An effect, because Back is pressed in the native host, outside React. It subscribes again when the dialog opens
    // or closes, because Back then closes the dialog and leaves the selection, as Back does in the existing Bloom Reader.
    useEffect(
        () =>
            backend().on("endSelection", () => {
                if (bookToDelete) {
                    setBookToDelete(undefined);
                    return;
                }
                setSelectedIds([]);
                setArrival(undefined);
                reportSelecting(false);
            }),
        [bookToDelete]
    );

    const deleteBook = (book: Book) => {
        setBookToDelete(undefined);
        endSelection();
        // The list loses the book when the backend sends collectionChanged.
        backend()
            .methods.deleteBook({ bookId: book.id })
            .catch((e) => console.warn("Could not delete the book.", e));
    };

    const longPressHandlers = useLongPress();

    const booksJsx = list.map((item) => {
        // A shelf's id comes from its file and a book's from the backend, so the two could be equal.
        const key = `${isShelf(item) ? "shelf" : "book"}:${item.id}`;
        if (isShelf(item))
            return (
                <div
                    key={key}
                    onClick={(e) => {
                        e.stopPropagation();
                        itemTouch(item);
                    }}
                >
                    <span>ShelfListItem is not implemented yet.</span>
                </div>
            );
        return (
            <div
                key={key}
                data-book-id={item.id}
                css={css`
                    // A long press would otherwise select the title's text.
                    user-select: none;
                    -webkit-touch-callout: none;
                `}
                {...longPressHandlers(
                    () => longPress(item),
                    () => itemTouch(item)
                )}
            >
                <BookListItem
                    book={item}
                    isSelected={selectedIds.includes(item.id)}
                    isHighlighted={item.id === highlightedBookId}
                />
            </div>
        );
    });

    // const host = "https://bloomlibrary.org";
    const host = "https://alpha.bloomlibrary.org";
    // const host = "https://dev-alpha.bloomlibrary.org";
    const libraryUrl = host + "/app-hosted-v1/langs";

    const selectedBook =
        selectedIds.length === 1
            ? bookCollection.books.find((b) => b.id === selectedIds[0])
            : undefined;

    return (
        <>
            <div
                ref={listRef}
                // A tap outside the rows ends the selection. The rows and the selection bar stop their own clicks.
                onClick={() => {
                    if (selecting) endSelection();
                }}
                css={css`
                    min-height: 100vh;
                `}
            >
                {selecting ? (
                    <SelectionAppBar
                        onClose={endSelection}
                        // As in the existing Bloom Reader, Delete is offered only while one book is selected.
                        onDelete={
                            selectedBook
                                ? () => setBookToDelete(selectedBook)
                                : undefined
                        }
                    />
                ) : (
                    <BloomReaderAppBar />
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
            {/* Outside the list, because React passes the dialog's clicks up to the list, which would end the selection. */}
            {bookToDelete && (
                <DeleteBookDialog
                    book={bookToDelete}
                    onCancel={() => setBookToDelete(undefined)}
                    onDelete={() => deleteBook(bookToDelete)}
                />
            )}
        </>
    );
};
