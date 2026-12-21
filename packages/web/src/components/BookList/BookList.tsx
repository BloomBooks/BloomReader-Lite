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
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import { FunctionComponent, useState } from "react";
import { FormattedMessage } from "react-intl";
import { backend } from "../../api/backend";
import { BloomReaderAppBar } from "./AppBar";
import BookListItem from "./BookListItem";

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

// TODO: This class needs to be renamed.
export const BookList: FunctionComponent = () => {
    const [selectedItem, setSelectedItem] = useState<BookOrShelf | undefined>(
        undefined
    );
    // const theme = useTheme();

    const [bookCollection, setBookCollection] = useState<BookCollection>(
        emptyBookCollection()
    );

    // // TODO: This is way too small in Landscape mode. not sure why.
    // const headerImageHeight =
    //     useHeaderHeight() - Constants.statusBarHeight - Spacing.Small;

    // const bloomContext = React.useContext(BloomContext);

    // const selectItem = (item: BookOrShelf) => {
    //     setSelectedItem(item);
    // };

    const clearSelectedItem = () => {
        setSelectedItem(undefined);
    };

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
        if (selectedItem) clearSelectedItem();
        else if (isShelf(item)) openShelf(item);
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

    // React.useEffect(() => {
    //     if (selectedItem) {
    //         const deleteSelectedItem = async () => {
    //             if (!selectedItem) {
    //                 console.warn(
    //                     "deletedSelectedItem called, but selectedItem is undefined."
    //                 );
    //                 return;
    //             }
    //             const newCollection = await deleteBookOrShelf(selectedItem);
    //             bloomContext.setBookCollection(newCollection);
    //             clearSelectedItem();
    //         };

    //         navigation.setOptions({
    //             //headerTitle: displayName(selectedItem), //BloomReader-RN does this, but BloomReader Android just leaves it blank.
    //             headerTitle: "",
    //             headerLeft: () => (
    //                 <BRHeaderButtons>
    //                     <Item
    //                         title="back"
    //                         iconName={
    //                             Platform.OS === "ios"
    //                                 ? "ios-arrow-back"
    //                                 : "md-arrow-back"
    //                         }
    //                         onPress={clearSelectedItem}
    //                     />
    //                 </BRHeaderButtons>
    //             ),
    //             headerRight: () => (
    //                 <BRHeaderButtons>
    //                     {/* Sharing not supported in this version */}
    //                     {/* <Item
    //                         title="share"
    //                         iconName="md-share"
    //                         onPress={shareSelectedItem)}
    //                     /> */}
    //                     <Item
    //                         title="trash"
    //                         iconName={
    //                             Platform.OS === "ios" ? "ios-trash" : "md-trash"
    //                         }
    //                         onPress={deleteSelectedItem}
    //                     />
    //                 </BRHeaderButtons>
    //             ),
    //         });
    //     } else {
    //         navigation.setOptions({
    //             headerTitle: route.params.shelf
    //                 ? displayName(route.params.shelf)
    //                 : () => <HeaderImage height={headerImageHeight} />,
    //             headerLeft: route.params.shelf
    //                 ? undefined
    //                 : () => (
    //                       // Let ReactNavigation supply the default back arrow
    //                       <BRHeaderButtons>
    //                           <Item
    //                               title="drawer"
    //                               iconName="md-menu"
    //                               onPress={
    //                                   navigation.getParent<
    //                                       DrawerNavigationProp<RootDrawerParamList>
    //                                   >()?.toggleDrawer
    //                               }
    //                               accessibilityLabel={I18n.t("Main Menu")}
    //                           />
    //                       </BRHeaderButtons>
    //                   ),
    //             headerRight: undefined,
    //         });
    //     }
    // }, [
    //     route.params.shelf,
    //     navigation,
    //     selectedItem,
    //     headerImageHeight,
    //     bloomContext,
    // ]);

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

    const booksJsx = list.map((item) => {
        return (
            <div
                // A shelf's id comes from its file and a book's from the backend, so the two could be equal.
                key={`${isShelf(item) ? "shelf" : "book"}:${item.id}`}
                onClick={() => itemTouch(item)}
                // onContextMenu={(e) => {
                //     //     // TODO: Figure out longpress instead
                //     //   e.preventDefault(); // Prevent default context menu
                //     //   selectItem(item);
                // }}
            >
                {isShelf(item) ? (
                    <span>ShelfListItem is not implemented yet.</span>
                ) : (
                    // <span>BookListItem</span>
                    //   <ShelfListItem shelf={item} isSelected={selectedItem === item} />
                    <BookListItem
                        book={item}
                        isSelected={selectedItem === item}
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
        <div>
            <BloomReaderAppBar />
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
        </div>
    );
};
