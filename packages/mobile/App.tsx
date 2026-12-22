import { Color } from "bloom-reader-shared/constants/Color";
import { useMountEffect } from "bloom-reader-shared/util/useMountEffect";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as React from "react";
import { useCallback, useState, useSyncExternalStore } from "react";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { type Edge, SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { requestLocationAccess, startAnalytics } from "./src/analytics/appAnalytics";
import { WebviewHost } from "./src/WebviewHost";
import { StartupFailed, WebViewVersionCheck } from "./src/components/NativeScreens";
import { readerScreen } from "./src/host/services";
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

const ANDROID = Platform.OS === "android";
const TOP: Edge[] = ["top"];
const ALL_BUT_TOP: Edge[] = ["right", "bottom", "left"];
const NO_EDGES: Edge[] = [];
// Android 11 (API 30) and later give no inset for a hidden bar, only one for a camera cutout. Earlier versions give a
// hidden bar's inset as if it showed.
const HIDDEN_BARS_HAVE_INSETS = ANDROID && Number(Platform.Version) < 30;

export default function App() {
    const { statusBar, navigationBar } = useSyncExternalStore(readerScreen.subscribe, readerScreen.systemBars);
    // The status bar is hidden only while a book is open, on Android.
    const reading = !statusBar;
    const [appIsReady, setAppIsReady] = useState(false);
    // Whether the app could not prepare the book list or Bloom Player, so that its WebView would show nothing.
    const [startupFailed, setStartupFailed] = useState(false);

    // Besides height and width, the object also contains scale and fontsize,
    // should we ever have need of them.
    const windowSize = useWindowDimensions();

    const styles = StyleSheet.create({
        container: {
            flex: 1,
            // White, because the icons of iOS's status bar and Android's navigation bar are dark even when the device is
            // in dark mode. While a book is open on Android, black beside a camera cutout, as in the existing Bloom Reader.
            backgroundColor: ANDROID && reading ? "black" : "white",
            height: windowSize.height, // Setting the width/height seems to be necessary for WebView to show up
            width: windowSize.width,
        },
        // Behind Android's status bar, the existing Bloom Reader's colorPrimaryDark.
        statusBar: { backgroundColor: reading ? "black" : Color.primaryDark },
        content: { flex: 1 },
    });

    // An effect, because startupTasks prepares storage outside React before the app can show anything,
    // and the cleanup must reset appIsReady when hot reload remounts App.
    useMountEffect(() => {
        async function prepare() {
            try {
                // Pre-load fonts, make any API calls you need to do here
                await startupTasks();
            } catch (e) {
                logError(`Bloom Reader could not start: ${errorWithStack(e)}`);
                setStartupFailed(true);
            } finally {
                // Tell the application to render
                console.info("Setting appIsReady=true.");
                setAppIsReady(true);
                // As the existing Bloom Reader asks once its book list shows.
                requestLocationAccess();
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
        <SafeAreaProvider>
            <SafeAreaView
                style={styles.container}
                // The book gets the area of the bars that are hidden while it is open.
                edges={!ANDROID ? undefined : HIDDEN_BARS_HAVE_INSETS && !navigationBar ? NO_EDGES : ALL_BUT_TOP}
                onLayout={onLayoutRootView}
            >
                {ANDROID && (
                    <SafeAreaView
                        style={styles.statusBar}
                        edges={HIDDEN_BARS_HAVE_INSETS && !statusBar ? NO_EDGES : TOP}
                    />
                )}
                <View style={styles.content}>
                    {startupFailed ? <StartupFailed /> : <WebviewHost />}
                    {/* The test is for Android's System WebView, which iOS does not have. */}
                    {ANDROID && <WebViewVersionCheck />}
                </View>
                <StatusBar style={ANDROID ? "light" : "auto"} />
            </SafeAreaView>
        </SafeAreaProvider>
    );
}
