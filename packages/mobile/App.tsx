import { useMountEffect } from "@shared/util/useMountEffect";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as React from "react";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { Platform, StyleSheet, useWindowDimensions } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import WebView from "react-native-webview";
import { BloomContext } from "./src/BloomContext";
import { startAnalytics } from "./src/analytics/appAnalytics";
import { WebviewHost } from "./src/WebviewHost";
import { StartupFailed, WebViewVersionCheck } from "./src/components/NativeScreens";
import {
    getCurrentCollection,
    subscribeToCollectionChanges,
} from "./src/models/BookCollection";
import { errorWithStack, logError, writeToErrorLog } from "./src/util/ErrorLog";
import { logNewAppVersion } from "./src/util/logNewAppVersion";
import startupTasks from "./src/util/StartupTasks";
import { recordUncaughtErrors } from "./src/util/uncaughtErrors";

// First, so that the error log gets any error that the rest of the app's start throws.
recordUncaughtErrors(ErrorUtils, writeToErrorLog);
logNewAppVersion();
// Keep the splash screen visible while we fetch resources
SplashScreen.preventAutoHideAsync();
// Once for each start of the app, as the existing Bloom Reader sets its analytics up when its process starts.
startAnalytics();

export default function App() {
    const [appIsReady, setAppIsReady] = useState(false);
    // Whether the app could not prepare the book list or Bloom Player, so that its WebView would show nothing.
    const [startupFailed, setStartupFailed] = useState(false);
    const [drawerLockMode, setDrawerLockMode] = useState<
        "unlocked" | "locked-closed"
    >("unlocked");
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
    const bookCollection = useSyncExternalStore(
        subscribeToCollectionChanges,
        getCurrentCollection
    );

    // An effect, because startupTasks prepares storage outside React before the app can show anything,
    // and the cleanup must reset appIsReady when hot reload remounts App.
    useMountEffect(() => {
        async function prepare() {
            try {
                // Pre-load fonts, make any API calls you need to do here
                await startupTasks();
            } catch (e) {
                logError({ logMessage: `Bloom Reader could not start: ${errorWithStack(e)}` });
                setStartupFailed(true);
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
            setStartupFailed(false);
        };
    });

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
                    {startupFailed ? <StartupFailed /> : <WebviewHost />}
                    {/* The test is for Android's System WebView, which iOS does not have. */}
                    {Platform.OS === "android" && <WebViewVersionCheck />}
                    <StatusBar style="auto" />
                </SafeAreaView>
            </SafeAreaProvider>
        </BloomContext.Provider>
    );
}
