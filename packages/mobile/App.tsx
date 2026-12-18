import {
    BookCollection,
    emptyBookCollection,
} from "@shared/models/BookCollection";
import { useMountEffect } from "@shared/util/useMountEffect";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, useWindowDimensions } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import WebView from "react-native-webview";
import { BloomContext } from "./src/BloomContext";
import { WebviewHost } from "./src/WebviewHost";
import { subscribeToCollectionChanges } from "./src/models/BookCollection";
import startupTasks from "./src/util/StartupTasks";

// Keep the splash screen visible while we fetch resources
SplashScreen.preventAutoHideAsync();

export default function App() {
    const [appIsReady, setAppIsReady] = useState(false);
    const [drawerLockMode, setDrawerLockMode] = useState<
        "unlocked" | "locked-closed"
    >("unlocked");
    const [bookCollection, setBookCollection] = useState<BookCollection>(
        emptyBookCollection()
    );
    const webviewRef = useRef<WebView<object>>(null);

    // Besides height and width, the object also contains scale and fontsize,
    // should we ever have need of them.
    const windowSize = useWindowDimensions();

    const styles = StyleSheet.create({
        container: {
            flex: 1,
            backgroundColor: "white", // Without this, it is black behind the status bar's dark icons when the device is in dark mode
            height: windowSize.height, // Setting the width/height seems to be necessary for WebView to show up
            width: windowSize.width,
        },
    });

    // The book list follows every change to the collection, so no code that changes it needs to tell the list.
    // An effect, because the collection is a store outside React, and the subscription must end when App unmounts.
    // Not useSyncExternalStore, because BookCollection keeps no copy of the current collection for it to read.
    // It subscribes before startupTasks, which imports the sample book.
    useMountEffect(() => subscribeToCollectionChanges(setBookCollection));

    // componentDidMount effects
    useEffect(() => {
        async function prepare() {
            try {
                // Pre-load fonts, make any API calls you need to do here
                await startupTasks();
            } catch (e) {
                console.warn(e);
                // TODO: Politely inform the end user too.
            } finally {
                // Tell the application to render
                console.info("Setting appIsReady=true.");
                setAppIsReady(true);
            }
        }

        prepare();

        // Cleanup on unmount
        return () => {
            // You might think this is unnecessary, because "Why would the top-level component unmount?"
            // It's here because of Expo's hot reload, which when it reloads will cause this component to be re-mounted.
            // "Ok, but shouldn't the state be re-initialized?"
            // Ah, no, preserving the state for you is one of the features of Hot Reload,
            // and it's normally helpful, but not for {appIsReady}. I wish it reset that state instead.
            // To counteract Hot Reload preserving the state, we should explicitly reset appIsReady
            // when the component unmounts.
            setAppIsReady(false);
        };
    }, []);

    const onLayoutRootView = useCallback(async () => {
        if (appIsReady) {
            // This tells the splash screen to hide immediately! If we call this after
            // `setAppIsReady`, then we may see a blank screen while the app is
            // loading its initial state and rendering its first pixels. So instead,
            // we hide the splash screen once we know the root view has already
            // performed layout.
            await SplashScreen.hideAsync();
        }
    }, [appIsReady]);

    if (!appIsReady) {
        return null;
    }

    return (
        <BloomContext.Provider
            value={{
                bookCollection,
                drawerLockMode,
                setDrawerLockMode: (
                    lockMode: "unlocked" | "locked-closed"
                ) => setDrawerLockMode(lockMode),
                activeWebviewRef: webviewRef,
            }}
        >
            <SafeAreaProvider>
                <SafeAreaView
                    style={styles.container}
                    onLayout={onLayoutRootView}
                >
                    <WebviewHost />
                    <StatusBar style="auto" />
                </SafeAreaView>
            </SafeAreaProvider>
        </BloomContext.Provider>
    );
}
