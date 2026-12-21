import { DownloadProgress, DownloadTask } from "expo-file-system";
import * as Linking from "expo-linking";
import * as React from "react";
import { useMountEffect } from "@shared/util/useMountEffect";
import {
    FunctionComponent,
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";
import { BackHandler, StyleSheet } from "react-native";
// import { Snackbar } from "react-native-paper";
import { WebView } from "react-native-webview";
import {
    FileDownloadEvent,
    ShouldStartLoadRequest,
    WebViewNavigation,
} from "react-native-webview/lib/WebViewTypes";
import { createServer, sendEvent } from "@shared/bridge/server";
import { BloomContext } from "./BloomContext";
import { bridgeEventHandlers, bridgeHandlers } from "./api/api";
import { frontendCollection } from "./api/bookIds";
import { receiveBloomPlayerMessage, receiveMessage } from "./api/receiveMessage";
import { createWebViewHostTransport } from "./api/webViewHostTransport";
// import { DownloadProgressView } from "./components/DownloadProgressView";
import { LibraryBar } from "./components/LibraryBar";
import { Locations } from "./constants/Locations";
import {
    getCurrentCollection,
    importBookToCollection,
    syncCollectionAndFetch,
} from "./models/BookCollection";
import { downloadBookFile } from "./storage/downloadBook";
import { ensureFolder } from "./util/FileUtil";
import { Path } from "./util/Path";
import { backAction, screenAt } from "./util/Screen";
import { BRIDGE_TOKEN } from "./util/bridgeToken";
import { createUrlSafely } from "./util/UrlUtil";
import { WebviewUtil } from "./util/WebviewUtil";

// Never log this: it holds the token.
const BRIDGE_SCRIPT = WebviewUtil.beforeContentLoaded(BRIDGE_TOKEN);
const WEB_BUNDLE_PATH = `${Locations.WebRootFolder}/index.html`;

export const WebviewHost: FunctionComponent = () => {
    // Note: Right now this is a single webview that hosts the entire webapp.
    // That's simpler in some ways, but more complicated in others.
    // One annoying thing is that all the native layer code for each of the scenarios is jammed into a single component.
    // You could have more separation using a separate webview instance for each one, but then you have more boilerplate
    // with navigating between native screens and such. So it's a judgment call as to which you want.
    const bloomContext = React.useContext(BloomContext);
    const webviewRef = bloomContext.activeWebviewRef;

    const [activeUrl, setActiveUrl] = useState(WEB_BUNDLE_PATH); // The URL that the WebView shows
    const [pageTitle, setPageTitle] = useState("");
    const [canGoBack, setCanGoBack] = useState(false);
    const screen = screenAt(activeUrl);
    // The page that the WebView shows, for deciding which messages to accept. A ref, set as each navigation starts,
    // because a page may post before React renders with the new activeUrl, and its message must not be judged by the
    // page before.
    const topPageUrl = useRef(activeUrl);

    const [downloadStarted, setDownloadStarted] = React.useState(false);
    const [downloadProgress, setDownloadProgress] = React.useState(0);
    const [downloadComplete, setDownloadComplete] = React.useState(false);
    const [downloadBookTitle, setDownloadBookTitle] = React.useState("");
    const [downloadDestination, setDownloadDestination] = React.useState("");
    const [downloadTask, setDownloadTask] = React.useState<
        DownloadTask | undefined
    >(undefined);

    if (!webviewRef) {
        throw new Error(
            "activeWebviewRef should be initialized by BloomContext.provider"
        );
    }

    // The WebView loads its source again only when the URL changes, so each visit to the book list needs a URL of its own.
    // A script in the page cannot do this, because a page from the web may not go to a file.
    const [visit, setVisit] = useState(1);
    const showBookList = useCallback(() => setVisit((v) => v + 1), []);

    const uri = createUrlSafely(WEB_BUNDLE_PATH, {
        booksUrlRoot: Locations.BooksFolder,
        visit: visit.toString(),
    });

    // Returns false when Back should leave the app.
    const goBack = useCallback(() => {
        const action = backAction(screen, canGoBack);
        if (action === "leave-app") return false;
        if (action === "show-book-list") showBookList();
        else webviewRef.current?.goBack();
        return true;
    }, [screen, canGoBack, showBookList, webviewRef]);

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
    const [transport] = useState(createWebViewHostTransport);
    // The transport sends through the WebView, which the ref gives it once the WebView exists.
    const attachWebView = useCallback(
        (webView: WebView<object> | null) => {
            webviewRef.current = webView;
            transport.setWebView(webView);
        },
        [transport, webviewRef]
    );

    // An effect, because the server subscribes to the transport, which is a system outside React. It is made once and
    // stopped when the component goes: its handlers read the collection when each request arrives, and showBookList
    // never changes.
    useMountEffect(() => {
        const server = createServer(
            transport,
            bridgeHandlers(getCurrentCollection, showBookList),
            bridgeEventHandlers
        );
        return server.close;
    });

    useEffect(() => {
        // The other screens do not listen. The WebView may show the list again as it was, so it needs this when it returns.
        if (screen !== "book-list") return;

        sendEvent(
            transport,
            "collectionChanged",
            frontendCollection(bloomContext.bookCollection)
        );
    }, [bloomContext.bookCollection, transport, screen]);

    const downloadBookAsync = async (bloomPubUrl: string) => {
        const fileName = Path.getFileName(bloomPubUrl);

        // What if fileName contains "+" symbols instead of spaces?
        // Well, I figure it's going to get used as a file:// protocol URL for a while still,
        // so probably better to keep them encoded as "+" indefinitely,
        // at least until something user-presentable needs to be generated.

        // Ensure it ends with .bloompub, if it doesn't already.
        // (e.g. older ".bloomd" format)
        const bloomPubFileName = Path.changeExtension(fileName, "bloompub");
        ensureFolder(Locations.BooksFolder);
        const filePath = Path.join(Locations.BooksFolder, bloomPubFileName);
        setDownloadDestination(filePath);

        const decodedTitle = decodeURIComponent(getTitleFromName(fileName));
        setDownloadBookTitle(decodedTitle);

        const onProgressCallback = ({
            bytesWritten,
            totalBytes,
        }: DownloadProgress) => {
            // totalBytes is not positive when the server does not say how long the file is.
            setDownloadProgress(
                totalBytes > 0 ? bytesWritten / totalBytes : 0
            );
        };
        setDownloadStarted(true);
        const downloaded = await downloadBookFile(
            bloomPubUrl,
            filePath,
            onProgressCallback,
            setDownloadTask
        );
        if (!downloaded) return; // paused

        setDownloadComplete(true);
        setDownloadProgress(1.0); // just in case
        setDownloadTask(undefined);

        console.log("Download complete.");

        await importBookToCollection(filePath, "AppHostedLibraryDownload");
    };

    return (
        <>
            {screen === "library" && (
                <LibraryBar
                    title={pageTitle}
                    onBack={goBack}
                    onMyBooks={showBookList}
                />
            )}
            <WebView<object>
                ref={attachWebView}
                style={styles.webViewStyles}
                source={{ uri }}
                // Note: On Android, the injectedJavscript prop often causes (maybe 95% of the time) an ERR_ACCESS_DENIED error
                // But the injectedJavaScriptBeforeContentLoaded version doesn't have that problem
                injectedJavaScriptBeforeContentLoaded={BRIDGE_SCRIPT}
                // An old Android System WebView loses the script above (see WebviewUtil.beforeContentLoaded), so it
                // goes in again once the page has loaded. In a page that already has it, it does nothing.
                onLoadEnd={() => webviewRef.current?.injectJavaScript(BRIDGE_SCRIPT)}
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
                    setCanGoBack(event.canGoBack);
                    // Until a page has a title, Android gives its address.
                    setPageTitle(
                        event.title && !event.url.endsWith(event.title)
                            ? event.title
                            : "Bloom Reader"
                    );
                }}
                onMessage={(event) =>
                    receiveMessage(
                        event.nativeEvent,
                        Locations.WebRootFolder,
                        BRIDGE_TOKEN,
                        topPageUrl.current,
                        {
                            bridge: transport.deliver,
                            bloomPlayer: (data) =>
                                receiveBloomPlayerMessage(data, showBookList),
                        }
                    )
                }
                onShouldStartLoadWithRequest={(
                    event: ShouldStartLoadRequest
                ) => {
                    const urlStr = event.url;
                    const url = new URL(urlStr);

                    // Goal: If a book has a normal hyperlink (not file:///), it should open in the OS's browser, not the webview.
                    if (screen === "book" && url.protocol !== "file:") {
                        Linking.openURL(event.url);
                        console.log(
                            "[WebviewHost] Opening URL in default browser instead of webview. URL: " +
                                url
                        );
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
                //
                // This is intended for the Find on Bloom Library scenario.
                // On Android this needs the patch to react-native-webview in patches/, without which the WebView saves
                // the file to the public Downloads folder instead.
                onFileDownload={async (event: FileDownloadEvent) => {
                    return downloadBookAsync(event.nativeEvent.downloadUrl);
                }}
            />
            {/* <Snackbar
                style={[styles.snackbar]}
                visible={downloadComplete}
                elevation={4}
                onDismiss={() => {
                    setDownloadComplete(false);
                }}
            >
                {`${downloadBookTitle} added or updated`}
            </Snackbar>
            <DownloadProgressView
                visible={downloadStarted}
                message={
                    !downloadComplete
                        ? `Downloading ${downloadBookTitle}`
                        : "Book download is complete"
                }
                progress={downloadProgress}
                loadingAction={{
                    label: "Cancel",
                    onPress: async () => {
                        if (!downloadTask) {
                            return;
                        }
                        downloadTask.cancel();

                        setDownloadTask(undefined);
                        setDownloadStarted(false);
                        setDownloadProgress(0);
                    },
                }}
                doneAction={{
                    label: "Read Now",
                    onPress: () => {
                        console.log(
                            "Pretending to navigate to " + downloadDestination
                        );
                        // TODO: Implement me
                        // navigation.navigate("BookReader", {
                        //     bookUrl: downloadDestination,
                        // });
                    },
                }}
            /> */}
        </>
    );
};

const styles = StyleSheet.create({
    webViewStyles: {
        flex: 1,
    },
});

// A translation of BloomReader's DownloadProgressView's titleFromName
const getTitleFromName = (name: string) => {
    // Filenames from BL commonly contain plus signs for spaces.
    // Nearly always things will be more readable if we replace them.
    // A sequence of three plus signs might indicate that the name really had a plus sign.
    // But it might equally indicate a sequence of undesirable characters that each got
    // changed to a space to make a file name. (We had some code briefly to treat three
    // plus signs specially, but got bad results for an Adangbe book called "Bɔ++++kuu.bloompub".)
    let result = name.replace(/\+/, " ");
    // The above might just possibly have produced a sequence of several spaces.
    while (result.indexOf("  ") >= 0) result = result.replace("  ", " ");
    // We don't need a file extension in the name.
    result = result.replace(".bloompub", "").replace(".bloomd", "");
    return result;
};

export default WebviewHost;
