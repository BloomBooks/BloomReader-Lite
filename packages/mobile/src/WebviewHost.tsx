import * as Linking from "expo-linking";
import * as React from "react";
import { useMountEffect } from "@shared/util/useMountEffect";
import { DOWNLOAD_BAR_HEIGHT } from "@shared/constants/Size";
import {
    FunctionComponent,
    useCallback,
    useEffect,
    useMemo,
    useReducer,
    useRef,
    useState,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
    bloomPlayerDeliveryScript,
    ToBloomPlayerMessage,
} from "@shared/toBackend/bloomPlayerMessages";
import { AppState, BackHandler, StyleSheet, ToastAndroid, View } from "react-native";
import { WebView, WebViewMessageEvent } from "react-native-webview";
import {
    FileDownloadEvent,
    ShouldStartLoadRequest,
    WebViewNavigation,
} from "react-native-webview/lib/WebViewTypes";
import { createServer, sendEvent } from "@shared/bridge/server";
import { BloomContext } from "./BloomContext";
import { readingReport } from "./analytics/appAnalytics";
import { bridgeEventHandlers, bridgeHandlers, HostHandlers } from "./api/api";
import { frontendCollection } from "./api/bookIds";
import {
    MessageSender,
    receiveBloomPlayerMessage,
    receiveMessage,
} from "./api/receiveMessage";
import { createWebViewHostTransport } from "./api/webViewHostTransport";
import { LibraryBar } from "./components/LibraryBar";
import { Locations } from "./constants/Locations";
import { createPageDataStore } from "./reader/pageData";
import { controlMessageFor } from "./reader/playerControl";
import {
    getCurrentCollection,
    syncCollectionAndFetch,
} from "./models/BookCollection";
import { createDownloadService } from "./storage/downloads";
import { createLostBooksFinder, lostBooksDevice } from "./storage/lostBooks";
import { createFileOpener } from "./storage/openFiles";
import { createWifiReceiver, wifiDevice } from "./storage/wifiReceive";
import { backAction, opensInDeviceBrowser, screenAt } from "./util/Screen";
import { BRIDGE_TOKEN } from "./util/bridgeToken";
import { createUrlSafely } from "./util/UrlUtil";
import { WebviewUtil } from "./util/WebviewUtil";
import { replaceWhenProcessEnds } from "./util/webViewProcess";

// Never log this: it holds the token.
const APP_SCRIPT = WebviewUtil.appScript(BRIDGE_TOKEN);
const LIBRARY_SCRIPT = WebviewUtil.libraryScript();
const WEB_BUNDLE_PATH = `${Locations.WebRootFolder}/index.html`;
const nextKey = (key: number) => key + 1;

// Another app sends a file as a content:// URI, or on old versions of Android as a file:// one. Other URLs that open the
// app, such as a development build's, are not files.
function isSentFile(url: string): boolean {
    return url.startsWith("content:") || url.startsWith("file:");
}

export const WebviewHost: FunctionComponent = () => {
    // The app's WebView shows the book list and Bloom Player. Bloom Library has a WebView of its own, which covers the
    // book list, so that the book list stays loaded underneath with its download progress bar and the book it
    // highlights. While a download runs, the library's WebView stops short of the bottom, where the bar shows.
    const bloomContext = React.useContext(BloomContext);
    const webviewRef = bloomContext.activeWebviewRef;
    const libraryRef = useRef<WebView<object>>(null);

    const [activeUrl, setActiveUrl] = useState(WEB_BUNDLE_PATH); // The URL that the app's WebView shows
    // The page that the app's WebView shows, for deciding which messages to accept. A ref, set as each navigation
    // starts, because a page may post before React renders with the new activeUrl, and its message must not be judged
    // by the page before.
    const topPageUrl = useRef(activeUrl);
    // Bloom Library, while it is open: the page it opened at, and what its WebView last reported.
    const [library, setLibrary] = useState<{
        url: string;
        title: string;
        canGoBack: boolean;
    }>();
    // The page that Bloom Library's WebView shows, which a download names in its analytics event, as the existing
    // Bloom Reader takes it from its WebView when a download starts. A ref, because only the download reads it.
    const libraryPage = useRef("");
    const [downloading, setDownloading] = useState(false);
    // A new key makes React replace a WebView, whose page process has ended (see replaceWhenProcessEnds).
    const [appWebViewKey, replaceAppWebView] = useReducer(nextKey, 0);
    const [libraryWebViewKey, replaceLibraryWebView] = useReducer(nextKey, 0);
    const appScreen = screenAt(activeUrl);
    const screen = library ? "library" : appScreen;
    const coveredByLibrary = library !== undefined && !downloading;

    if (!webviewRef) {
        throw new Error(
            "activeWebviewRef should be initialized by BloomContext.provider"
        );
    }

    // The WebView loads its source again only when the URL changes, so each visit to the book list needs a URL of its own.
    // A script in the page cannot do this, because a page from the web may not go to a file.
    const [visit, setVisit] = useState(1);
    const showBookList = useCallback(() => {
        setLibrary(undefined);
        // Under Bloom Library the book list is still loaded, and loading it again would lose its highlight.
        if (appScreen !== "book-list") setVisit((v) => v + 1);
    }, [appScreen]);

    const uri = createUrlSafely(WEB_BUNDLE_PATH, {
        booksUrlRoot: Locations.BooksFolder,
        visit: visit.toString(),
    });

    // Carries the bridge's messages to and from the book list's page.
    const [transport] = useState(createWebViewHostTransport);

    // Whether the book list has books selected, as it last said. Each time the book list loads, it says that it has none.
    const [selecting, setSelecting] = useState(false);
    // Whether the book list's navigation drawer or one of its dialogs is showing, as it last said. A page that loads
    // shows neither.
    const [drawerOpen, setDrawerOpen] = useState(false);
    // Whether the book list shows a shelf, as it last said. Each time the book list loads, it says which it shows.
    const [shelfOpen, setShelfOpen] = useState(false);

    // Returns false when Back should leave the app.
    const goBack = useCallback(() => {
        const action = backAction(
            screen,
            library?.canGoBack ?? false,
            selecting,
            drawerOpen,
            shelfOpen
        );
        if (action === "leave-app") return false;
        if (action === "close-drawer") sendEvent(transport, "closeDrawer", {});
        else if (action === "end-selection") sendEvent(transport, "endSelection", {});
        else if (action === "close-shelf") sendEvent(transport, "closeShelf", {});
        else if (action === "show-book-list") showBookList();
        else libraryRef.current?.goBack();
        return true;
    }, [screen, library?.canGoBack, selecting, drawerOpen, shelfOpen, transport, showBookList]);

    // Android's Back button
    useEffect(() => {
        const subscription = BackHandler.addEventListener(
            "hardwareBackPress",
            goBack
        );
        return () => subscription.remove();
    }, [goBack]);

    console.log({ uri });

    // An effect, because the collection must catch up with the book files on the device, outside React, when the
    // host first appears. The book list hears of the result through its subscription to the collection.
    useMountEffect(() => {
        syncCollectionAndFetch();
        // TODO: run checkForBooksToImport (see BloomReader-RN)
    });

    ////////////////////////////////////////////////////////
    // Sending and receiving messages to/from the webview //
    ////////////////////////////////////////////////////////
    const [downloads] = useState(() =>
        createDownloadService((event, params) => {
            sendEvent(transport, event, params);
            setDownloading(params.downloads.titles.length > 0);
        })
    );
    const [fileOpener] = useState(() => createFileOpener());
    const [wifiReceiver] = useState(() =>
        createWifiReceiver(wifiDevice(fileOpener.importFile), (progress) =>
            sendEvent(transport, "wifiProgress", progress)
        )
    );
    const [lostBooks] = useState(() =>
        createLostBooksFinder(lostBooksDevice(fileOpener.importFile))
    );
    // An effect, because the Bloom folder and the app's state are systems outside React. As in the existing Bloom
    // Reader, the books that arrived in the Bloom folder, such as from Bloom Editor over USB, are added as the app starts
    // and each time it comes back to the front, and the book list highlights the newest. A book list that is loaded
    // asks for it now; one that loads asks as it starts.
    useEffect(() => {
        const importArrived = () =>
            lostBooks
                .importArrived()
                .then((added) => {
                    if (added) sendEvent(transport, "oldBloomFolderBooksAdded", {});
                })
                .catch((e) => console.warn("Could not add the books in the Bloom folder.", e));
        importArrived();
        const subscription = AppState.addEventListener("change", (state) => {
            if (state === "active") importArrived();
        });
        return () => subscription.remove();
    }, [lostBooks, transport]);
    // An effect, because the app's state is a system outside React. As in the existing Bloom Reader, the phone stops
    // listening for books over WiFi while the app is in the background, and the receiver stops when the host goes.
    useEffect(() => {
        const subscription = AppState.addEventListener("change", wifiReceiver.appStateChanged);
        return () => {
            subscription.remove();
            wifiReceiver.stop();
        };
    }, [wifiReceiver]);
    // An effect, because the file that another app sent the app to open it comes from Android, outside React. The book
    // list asks for it when it loads.
    useMountEffect(() => {
        fileOpener.receive(
            Linking.getInitialURL().then((url) =>
                url && isSentFile(url) ? url : undefined
            )
        );
    });
    // An effect, because Android delivers a file that is sent while the app runs, outside React. As in the existing
    // Bloom Reader, the book list comes to the front to show it.
    useEffect(() => {
        const subscription = Linking.addEventListener("url", ({ url }) => {
            if (!isSentFile(url)) return;
            fileOpener.receive(url);
            showBookList();
            // A book list that is loaded asks now; one that loads asks as it starts.
            sendEvent(transport, "fileReceived", {});
        });
        return () => subscription.remove();
    }, [fileOpener, showBookList, transport]);
    // What the activities in each book keep for their pages, such as a quiz's answers.
    const [pageData] = useState(() => createPageDataStore(AsyncStorage, Locations.BooksFolder));
    const hostHandlers: HostHandlers = useMemo(
        () => ({
            showBookList,
            getDownloads: downloads.getDownloads,
            cancelDownloads: downloads.cancelAll,
            showToast: ({ message }) =>
                ToastAndroid.show(message, ToastAndroid.SHORT),
            setSelecting: ({ selecting }) => setSelecting(selecting),
            setDrawerOpen: ({ open }) => setDrawerOpen(open),
            setShelfOpen: ({ open }) => setShelfOpen(open),
            bookOpened: (bookPath) => {
                pageData.bookOpened(bookPath);
                readingReport.bookOpened();
            },
            importReceivedFile: fileOpener.importReceived,
            takeArrivedBook: lostBooks.takeArrivedBook,
            openFileFromDevice: fileOpener.pickAndImport,
            startWifiReceive: wifiReceiver.start,
            stopWifiReceive: wifiReceiver.stop,
            getOldBloomFolder: lostBooks.getOldBloomFolder,
            takeFirstRunOffer: lostBooks.takeFirstRunOffer,
            importLostBooks: lostBooks.importLostBooks,
        }),
        [showBookList, downloads, pageData, fileOpener, wifiReceiver, lostBooks]
    );
    const handlers = useMemo(
        () => bridgeHandlers(getCurrentCollection, hostHandlers),
        [hostHandlers]
    );
    const sendToBloomPlayer = useCallback(
        (message: ToBloomPlayerMessage | undefined) => {
            if (message)
                webviewRef.current?.injectJavaScript(
                    bloomPlayerDeliveryScript(message)
                );
        },
        [webviewRef]
    );

    // An effect, because the app's state is a system outside React. While a book is open, Bloom Player pauses when the
    // app goes to the background and resumes when it returns, as in the existing Bloom Reader.
    useEffect(() => {
        if (appScreen !== "book") return;
        const subscription = AppState.addEventListener("change", (state) =>
            sendToBloomPlayer(controlMessageFor(state))
        );
        return () => subscription.remove();
    }, [appScreen, sendToBloomPlayer]);
    // An effect, because the reading report lives outside React, and the screen leaving the book is what closes the
    // book. Its progress report goes then, as the existing Bloom Reader sends it when its reader screen closes.
    useEffect(() => {
        if (appScreen !== "book") return;
        return () => readingReport.bookClosed();
    }, [appScreen]);
    // The transport sends through the WebView, which the ref gives it once the WebView exists.
    const attachWebView = useCallback(
        (webView: WebView<object> | null) => {
            webviewRef.current = webView;
            transport.setWebView(webView);
        },
        [transport, webviewRef]
    );

    // An effect, because the server subscribes to the transport, which is a system outside React. Its handlers read
    // the collection when each request arrives, but showBookList changes with the screen, so the server is made again
    // when the handlers change and stopped when the component goes.
    useEffect(() => {
        const server = createServer(transport, handlers, bridgeEventHandlers);
        return server.close;
    }, [transport, handlers]);

    useEffect(() => {
        // The other screens do not listen. The WebView may show the list again as it was, so it needs this when it returns.
        if (appScreen !== "book-list") return;

        sendEvent(
            transport,
            "collectionChanged",
            frontendCollection(bloomContext.bookCollection)
        );
    }, [bloomContext.bookCollection, transport, appScreen]);

    // Each WebView has an onMessage of its own, so receiveMessage knows which one a message came from, and checks
    // it against that WebView and the page that posted it.
    const onMessageFrom = (sender: MessageSender) => (event: WebViewMessageEvent) =>
        receiveMessage(
            event.nativeEvent,
            sender,
            Locations.WebRootFolder,
            BRIDGE_TOKEN,
            topPageUrl.current,
            {
                bridge: transport.deliver,
                bloomPlayer: (data) => {
                    receiveBloomPlayerMessage(data, {
                        showBookList,
                        storePageData: pageData.store,
                    });
                    readingReport.receive(data);
                },
            }
        );

    return (
        <View style={styles.host}>
            <WebView<object>
                key={appWebViewKey}
                ref={attachWebView}
                // While Bloom Library covers this WebView, screen readers and Maestro must not reach the book list
                // underneath, as they cannot in the existing Bloom Reader, where the library is a screen of its own.
                // Android counts a transparent view as not visible to the user; marking the WebView unimportant for
                // accessibility does not keep its page out of the tree that Maestro reads. While a download runs, its bar
                // shows below Bloom Library in this WebView, so the WebView stays visible then.
                style={[styles.webViewStyles, coveredByLibrary && styles.hidden]}
                source={{ uri }}
                // Note: On Android, the injectedJavscript prop often causes (maybe 95% of the time) an ERR_ACCESS_DENIED error
                // But the injectedJavaScriptBeforeContentLoaded version doesn't have that problem
                injectedJavaScriptBeforeContentLoaded={APP_SCRIPT}
                scalesPageToFit={true}
                automaticallyAdjustContentInsets={false}
                javaScriptEnabled={true}
                allowFileAccess={true} // Needed for Android to access the HTM/HTML file on the filesystem
                allowFileAccessFromFileURLs={true} // Needed to load the HTML file. allowUniversalAccessFromFileURLs is fine too.
                // allowingReadAccessToURL is an iOS only prop.
                // At a high level, under many conditions, file:// requests other than the {source URI} won't work unless its path or a parent directory path
                // is granted explicit access via allowingReadAccessToURL
                // If the source is a file:// URI
                //    If this prop is NOT specified, then Webkit (iOS) only gives access to the source URI by default.
                //    If this prop IS specified, then Webkit (iOS) gives access to the path specified by this prop
                //       Beware: It seems that if Source URI is not under this path, then the Source URI won't be loaded at all!
                // If the source is a http:// URI
                //    It seems that no file:// URI's can be loaded, regardless of what allowingReadAccessToUrl says
                // Note: Setting allowReadAccess to the shared ancestor of the Cache directory and Documents directory
                //    (i.e. file:///var/mobile/Containers/Data/Application/{guid})
                //     didn't allow both cache and documents directory to be accessed, sadly.
                //     Only the cache directory was accessible (probably because that was the one the sourceUri was located in)
                allowingReadAccessToURL={Locations.CacheFolder}
                mediaPlaybackRequiresUserAction={false}
                onNavigationStateChange={(event: WebViewNavigation) => {
                    topPageUrl.current = event.url;
                    setActiveUrl(event.url);
                }}
                // A page that loads shows no drawer, and so no screen that receives books over WiFi.
                onLoadStart={() => {
                    setDrawerOpen(false);
                    wifiReceiver.stop();
                }}
                onLoadEnd={(event) => {
                    // An old Android System WebView loses the script above (see WebviewUtil.appScript), so it goes in
                    // again once the page has loaded. In a page that already has it, it does nothing.
                    webviewRef.current?.injectJavaScript(APP_SCRIPT);
                    // Bloom Player gets back what the book's pages stored the last time it was open.
                    if (screenAt(event.nativeEvent.url) === "book")
                        pageData.restoreMessage().then(sendToBloomPlayer);
                }}
                onMessage={onMessageFrom("app")}
                {...replaceWhenProcessEnds("app", replaceAppWebView)}
                onShouldStartLoadWithRequest={(
                    event: ShouldStartLoadRequest
                ) => {
                    const url = new URL(event.url);
                    if (url.protocol === "file:") return true;

                    // Goal: If a book has a normal hyperlink (not file:///), it should open in the OS's browser, not the webview.
                    if (appScreen === "book") {
                        Linking.openURL(event.url);
                        console.log(
                            "[WebviewHost] Opening URL in default browser instead of webview. URL: " +
                                url
                        );
                        return false;
                    }
                    // The book list's "Get more books" goes to Bloom Library, which opens in its own WebView.
                    if (url.protocol === "https:" || url.protocol === "http:") {
                        setLibrary({
                            url: event.url,
                            title: "Bloom Reader",
                            canGoBack: false,
                        });
                        return false;
                    }
                    console.log("Loading url: " + url);
                    return true;
                }}
                //
                // BloomReader-RN used these, but not sure if they're needed or not
                originWhitelist={["*"]} // Some widgets need this to load their content
                // domStorageEnabled={true}
                // mixedContentMode="always"
                // allowUniversalAccessFromFileURLs={true}
            />
            {library && (
                <View
                    style={[
                        styles.library,
                        { bottom: downloading ? DOWNLOAD_BAR_HEIGHT : 0 },
                    ]}
                >
                    <LibraryBar
                        title={library.title}
                        onBack={goBack}
                        onMyBooks={showBookList}
                    />
                    <WebView<object>
                        key={libraryWebViewKey}
                        ref={libraryRef}
                        style={styles.webViewStyles}
                        source={{ uri: library.url }}
                        // The script gives Bloom Library its ParentProxy, whose go_home shows the book list.
                        injectedJavaScriptBeforeContentLoaded={LIBRARY_SCRIPT}
                        // Again once the page has loaded, as for the app's WebView.
                        onLoadEnd={() => libraryRef.current?.injectJavaScript(LIBRARY_SCRIPT)}
                        javaScriptEnabled={true}
                        mediaPlaybackRequiresUserAction={false}
                        onNavigationStateChange={(event: WebViewNavigation) => {
                            libraryPage.current = event.url;
                            setLibrary(
                                (open) =>
                                    open && {
                                        ...open,
                                        canGoBack: event.canGoBack,
                                        // Until a page has a title, Android gives its address.
                                        title:
                                            event.title &&
                                            !event.url.endsWith(event.title)
                                                ? event.title
                                                : "Bloom Reader",
                                    }
                            );
                        }}
                        onMessage={onMessageFrom("library")}
                        {...replaceWhenProcessEnds("library", replaceLibraryWebView)}
                        onShouldStartLoadWithRequest={(
                            event: ShouldStartLoadRequest
                        ) => {
                            if (!opensInDeviceBrowser(event.url)) return true;
                            Linking.openURL(event.url);
                            return false;
                        }}
                        // On Android this needs the patch to react-native-webview in patches/, without which the
                        // WebView saves the file to the public Downloads folder instead.
                        onFileDownload={(event: FileDownloadEvent) =>
                            downloads.start(event.nativeEvent.downloadUrl, libraryPage.current)
                        }
                    />
                </View>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    host: {
        flex: 1,
    },
    webViewStyles: {
        flex: 1,
    },
    hidden: {
        opacity: 0,
    },
    library: {
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
    },
});

export default WebviewHost;
