import * as Linking from "expo-linking";
import * as React from "react";
import { useMountEffect } from "@shared/util/useMountEffect";
import { DOWNLOAD_BAR_HEIGHT } from "@shared/constants/Size";
import type { BookOrShelf } from "@shared/models/BookOrShelf";
import { FunctionComponent, useCallback, useEffect, useReducer, useRef, useState } from "react";
import { AppState, BackHandler, StyleSheet, View } from "react-native";
import { WebView, WebViewMessageEvent } from "react-native-webview";
import {
    FileDownloadEvent,
    ShouldStartLoadRequest,
    WebViewNavigation,
    WebViewProgressEvent,
} from "react-native-webview/lib/WebViewTypes";
import { createServer, sendEvent } from "@shared/bridge/server";
import { BloomContext } from "./BloomContext";
import { appPageEnded, bridgeEventHandlers, bridgeHandlers } from "./api/api";
import { frontendCollection } from "./api/bookIds";
import { MessageSender, receiveMessage } from "./api/receiveMessage";
import { LibraryBar } from "./components/LibraryBar";
import { libraryTitle } from "./util/libraryTitle";
import { Locations } from "./constants/Locations";
import {
    arrivals,
    consoleErrors,
    downloads,
    fileOpener,
    lostBooks,
    reader,
    readerScreen,
    transport,
    wifiReceiver,
} from "./host/services";
import {
    getCurrentCollection,
    syncCollectionAndFetch,
} from "./models/BookCollection";
import { appNavigation, backAction, opensInDeviceBrowser } from "./util/Screen";
import { BRIDGE_TOKEN } from "./util/bridgeToken";
import { topPageAfterNavigation } from "./util/bridgeAccess";
import { createUrlSafely } from "./util/UrlUtil";
import { WebviewUtil } from "./util/WebviewUtil";
import { APP_WEBVIEW_ID } from "./util/appOrigin";
import { onConsoleError, pages } from "./util/appOriginModule";
import { replaceWhenProcessEnds } from "./util/webViewProcess";
import { createSentFiles } from "./host/sentFiles";
import { createUsbArrivalPoll } from "./storage/usbArrivalPoll";

// Never log this: it holds the token.
const APP_SCRIPT = WebviewUtil.appScript(BRIDGE_TOKEN);
const LIBRARY_SCRIPT = WebviewUtil.libraryScript();
const WEB_BUNDLE_PATH = `${pages.webRoot}/index.html`;
const nextKey = (key: number) => key + 1;

export const WebviewHost: FunctionComponent = () => {
    // The app's WebView shows the book list, which shows Bloom Player in a frame over itself, so that the book list
    // stays loaded underneath with its scroll position and its shelf. Bloom Library has a WebView of its own, which
    // covers the book list, so that the book list stays loaded underneath with its download strip and the book it
    // highlights. While the strip shows, the library's WebView stops short of the bottom, where the strip shows.
    const bloomContext = React.useContext(BloomContext);
    const webviewRef = bloomContext.activeWebviewRef;
    const libraryRef = useRef<WebView<object>>(null);

    // The page that the app's WebView shows, for deciding which messages to accept. A ref, set as each navigation
    // starts, because a page may post before React renders again, and its message must not be judged by the page
    // before.
    const topPageUrl = useRef(WEB_BUNDLE_PATH);
    // Bloom Library, while it is open: the page it opened at, and what its WebView last reported.
    const [library, setLibrary] = useState<{
        url: string;
        title: string;
        canGoBack: boolean;
    }>();
    // The page that Bloom Library's WebView shows, which a download names in its analytics event, as the existing
    // Bloom Reader takes it from its WebView when a download starts. A ref, because only the download reads it.
    const libraryPage = useRef("");
    // Whether the book list's download strip shows, as it last said; Bloom Library leaves room below it for the strip.
    const [downloadStripShown, setDownloadStripShown] = useState(false);
    // A new key makes React replace a WebView, whose page process has ended (see replaceWhenProcessEnds).
    const [appWebViewKey, replaceAppWebView] = useReducer(nextKey, 0);
    const [libraryWebViewKey, replaceLibraryWebView] = useReducer(nextKey, 0);
    const libraryOpen = library !== undefined;
    const screen = libraryOpen ? "library" : "book-list";
    const coveredByLibrary = libraryOpen && !downloadStripShown;

    if (!webviewRef) {
        throw new Error(
            "activeWebviewRef should be initialized by BloomContext.provider"
        );
    }

    // Closes Bloom Library, which shows the book list under it.
    const showBookList = useCallback(() => setLibrary(undefined), []);

    const uri = createUrlSafely(WEB_BUNDLE_PATH, {
        booksUrlRoot: Locations.BooksFolder,
    });

    // Whether the book list shows something that Back closes, as it last said. A page that loads shows nothing, and
    // the book list says so as it loads.
    const [pageHandlesBack, setPageHandlesBack] = useState(false);

    // Returns false when Back should leave the app.
    const goBack = useCallback(() => {
        const action = backAction(screen, library?.canGoBack ?? false, pageHandlesBack);
        if (action === "leave-app") return false;
        if (action === "back-in-page") sendEvent(transport, "backPressed", {});
        else if (action === "show-book-list") showBookList();
        else libraryRef.current?.goBack();
        return true;
    }, [screen, library?.canGoBack, pageHandlesBack, showBookList]);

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
    // Whether Bloom Library covers the book list, for the check for books that arrive over USB, which runs outside
    // React. A ref, because only that check reads it.
    const libraryOpenForPoll = useRef(libraryOpen);
    // An effect, because the Bloom folder and the app's state are systems outside React. As in the existing Bloom
    // Reader, the books that arrived in the Bloom folder, such as from Bloom Editor over USB, are added as the app starts
    // and each time it comes back to the front, and the book list highlights the newest. While the app is in front and
    // the book list shows, neither covered by a book nor by Bloom Library, the app also looks every second for a book
    // that Bloom Editor copies there over USB (see importIfUsbArrived).
    useMountEffect(() => {
        const added = (newest: BookOrShelf | undefined) => {
            if (newest) arrivals.bloomFolderBookAdded(newest);
        };
        const importArrived = () =>
            lostBooks
                .importArrived()
                .then(added)
                .catch((e) => console.warn("Could not add the books in the Bloom folder.", e));
        const usbPoll = createUsbArrivalPoll(
            () => lostBooks.importIfUsbArrived().then(added),
            () => !reader.open && !libraryOpenForPoll.current
        );
        importArrived();
        if (AppState.currentState === "active") usbPoll.start();
        const subscription = AppState.addEventListener("change", (state) => {
            if (state === "active") {
                importArrived();
                usbPoll.start();
            } else usbPoll.stop();
        });
        return () => {
            subscription.remove();
            usbPoll.stop();
        };
    });
    // An effect, because the system runs the downloads, outside React. As the app starts, it follows again the downloads
    // that ran on while it was not running; the book list hears of them once it listens (see the contract's
    // `listenToDownloads`). While the app runs, it follows each download that it starts to its end.
    useMountEffect(() => {
        downloads.resume().catch((e) => console.warn("Could not follow the downloads that ran on.", e));
    });
    // An effect, because the arrivals and the check for books that arrive over USB are outside React: a book found in
    // the Bloom folder while Bloom Library covers the book list is announced once the list shows (see
    // holdBloomFolderBook), and the check does not look while it covers the list.
    useEffect(() => {
        arrivals.holdBloomFolderBook(libraryOpen);
        libraryOpenForPoll.current = libraryOpen;
    }, [libraryOpen]);
    // An effect, because the app's state is a system outside React. As in the existing Bloom Reader, the phone stops
    // listening for books over WiFi while the app is in the background, and the receiver stops when the host goes.
    useMountEffect(() => {
        const subscription = AppState.addEventListener("change", wifiReceiver.appStateChanged);
        return () => {
            subscription.remove();
            wifiReceiver.stop();
        };
    });
    // An effect, because the app's state is a system outside React. As in the existing Bloom Reader's onResume, the
    // system bars are set again for the open book each time the app comes back to the front. The book list hears of
    // each change, so that the open book pauses as in the existing Bloom Reader's onPause, which Android calls also
    // when the app is in split screen and another app's window, or a dialog over the app, takes the front.
    useMountEffect(() => {
        const subscription = AppState.addEventListener("change", (state) => {
            if (state === "active") readerScreen.appResumed();
            sendEvent(transport, "appActive", { active: state === "active" });
        });
        return () => subscription.remove();
    });
    // An effect, because the files that other apps send come from Android, outside React: the one that started the
    // app, and each one sent while it runs. Each is added as it arrives, and the book list shows what became of it. As
    // in the existing Bloom Reader, a file sent while the app runs brings the book list to the front.
    useMountEffect(() => {
        const sentFiles = createSentFiles({
            importFile: fileOpener.importFile,
            fileSent: arrivals.fileSent,
            showBookList: () => {
                showBookList();
                sendEvent(transport, "closeBook", {});
            },
        });
        Linking.getInitialURL()
            .then(sentFiles.appStarted)
            .catch((e) => console.warn("Could not read the file that started the app.", e));
        const subscription = Linking.addEventListener("url", ({ url }) => sentFiles.received(url));
        return () => subscription.remove();
    });

    // An effect, because the WebView's console is outside React: modules/app-origin reports the errors of every frame,
    // which react-native-webview's own script cannot reach in a book's activities.
    useMountEffect(() => onConsoleError(consoleErrors));

    // The transport sends through the WebView, which the ref gives it once the WebView exists.
    const attachWebView = useCallback(
        (webView: WebView<object> | null) => {
            webviewRef.current = webView;
            transport.setWebView(webView);
            if (!webView) downloads.pageGone();
        },
        [webviewRef]
    );

    // An effect, because the server subscribes to the transport, which is a system outside React. Its handlers read
    // the collection when each request arrives, and the host's own handlers do not change, so it is made once.
    useMountEffect(() => {
        const handlers = bridgeHandlers(getCurrentCollection, {
            showBookList,
            setHandlesBack: ({ handles }) => setPageHandlesBack(handles),
            setDownloadStripShown: ({ shown }) => setDownloadStripShown(shown),
        });
        return createServer(transport, handlers, bridgeEventHandlers).close;
    });

    // An effect, because the book list's page is a system outside React. It hears of each change to the collection.
    useEffect(() => {
        sendEvent(transport, "collectionChanged", frontendCollection(bloomContext.bookCollection));
    }, [bloomContext.bookCollection]);

    // A new WebView loads the book list afresh, with no book open and no screen that receives books over WiFi.
    const appWebViewEnded = useCallback((crashed: boolean) => {
        appPageEnded(crashed);
        replaceAppWebView();
    }, []);

    // Each WebView has an onMessage of its own, so receiveMessage knows which one a message came from, and checks
    // it against that WebView and the page that posted it.
    const onMessageFrom = (sender: MessageSender) => (event: WebViewMessageEvent) =>
        receiveMessage(
            event.nativeEvent,
            sender,
            pages.webRoot,
            BRIDGE_TOKEN,
            topPageUrl.current,
            transport.deliver
        );

    return (
        <View style={styles.host}>
            <WebView<object>
                key={appWebViewKey}
                ref={attachWebView}
                // How modules/app-origin knows this WebView, whose requests outside the app's pages and the open book it
                // refuses, and whose console errors it reports.
                nativeID={APP_WEBVIEW_ID}
                // While Bloom Library covers this WebView, screen readers and Maestro must not reach the book list
                // underneath, as they cannot in the existing Bloom Reader, where the library is a screen of its own.
                // Android counts a transparent view as not visible to the user; marking the WebView unimportant for
                // accessibility does not keep its page out of the tree that Maestro reads. While the download strip shows,
                // it shows below Bloom Library in this WebView, so the WebView stays visible then.
                style={[styles.webViewStyles, coveredByLibrary && styles.hidden]}
                source={{ uri }}
                // Note: On Android, the injectedJavscript prop often causes (maybe 95% of the time) an ERR_ACCESS_DENIED error
                // But the injectedJavaScriptBeforeContentLoaded version doesn't have that problem
                injectedJavaScriptBeforeContentLoaded={APP_SCRIPT}
                scalesPageToFit={true}
                automaticallyAdjustContentInsets={false}
                javaScriptEnabled={true}
                // Where the app's origins serve the app's pages and the open book (Android), the pages may read no file.
                // Otherwise the WebView needs file access to load them.
                allowFileAccess={!pages.servedByOrigin}
                allowFileAccessFromFileURLs={!pages.servedByOrigin}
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
                    topPageUrl.current = topPageAfterNavigation(
                        topPageUrl.current,
                        event.url,
                        pages.webRoot,
                        reader.open
                    );
                }}
                onLoadEnd={() => {
                    // An old Android System WebView loses the script above (see WebviewUtil.appScript), so it goes in
                    // again once the page has loaded. In a page that already has it, it does nothing.
                    webviewRef.current?.injectJavaScript(APP_SCRIPT);
                }}
                onMessage={onMessageFrom("app")}
                {...replaceWhenProcessEnds("app", appWebViewEnded)}
                onShouldStartLoadWithRequest={(event: ShouldStartLoadRequest) => {
                    const action = appNavigation(event.url, reader.open);
                    if (action === "device-browser") {
                        console.log(`[WebviewHost] Opening ${event.url} in the device's browser.`);
                        Linking.openURL(event.url).catch((e) =>
                            console.warn(`Could not open ${event.url}.`, e)
                        );
                    } else if (action === "library") {
                        setLibrary({ url: event.url, title: "Bloom Reader", canGoBack: false });
                    }
                    return action === "load";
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
                        { bottom: downloadStripShown ? DOWNLOAD_BAR_HEIGHT : 0 },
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
                                        title: libraryTitle(event.title, event.url),
                                    }
                            );
                        }}
                        // On Android each new title of the page comes as progress (see the patch to
                        // react-native-webview in patches/), also when the site changes it without a navigation.
                        onLoadProgress={({ nativeEvent }: WebViewProgressEvent) => {
                            const title = libraryTitle(nativeEvent.title, nativeEvent.url);
                            // Most progress leaves the title as it was, and then the host need not draw again.
                            setLibrary((open) => (open && open.title !== title ? { ...open, title } : open));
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
