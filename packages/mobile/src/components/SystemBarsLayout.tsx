import { Color } from "bloom-reader-shared/constants/Color";
import { NavigationBar } from "expo-navigation-bar";
import { StatusBar } from "expo-status-bar";
import { FunctionComponent, PropsWithChildren, useSyncExternalStore } from "react";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { type Edge, SafeAreaView } from "react-native-safe-area-context";
import { readerScreen } from "../host/services";

const ANDROID = Platform.OS === "android";
const TOP: Edge[] = ["top"];
const ALL_BUT_TOP: Edge[] = ["right", "bottom", "left"];

// Android 11 (API 30) and later give no inset for a hidden bar, only one for a camera cutout. Earlier versions give a
// hidden bar's inset as if it showed.
const HIDDEN_BARS_HAVE_INSETS = ANDROID && Number(Platform.Version) < 30;
const edgesBeside = (barShows: boolean, edges: Edge[]) => (HIDDEN_BARS_HAVE_INSETS && !barShows ? [] : edges);

/**
 * Lays the app out between the system bars. While a book is open, the book gets the area of the bars that are hidden,
 * with black beside a camera cutout, as in the existing Bloom Reader; on iOS also beside the home indicator, which the
 * system keeps clear. On Android, also as in the existing Bloom Reader, the status bar has the app bar's colour. It is a component of its own so that a bar that shows or hides does not draw `children` again.
 */
export const SystemBarsLayout: FunctionComponent<PropsWithChildren<{ onLayout: () => void }>> = ({
    onLayout,
    children,
}) => {
    const { statusBar, navigationBar } = useSyncExternalStore(readerScreen.subscribe, readerScreen.systemBars);
    const reading = !statusBar;
    const { height, width } = useWindowDimensions();
    // White, because the icons of iOS's status bar and Android's navigation bar are dark even when the device is in dark
    // mode. Setting the width and height seems to be necessary for WebView to show up.
    const container = { flex: 1, backgroundColor: reading ? "black" : "white", height, width };
    return (
        <SafeAreaView
            style={container}
            edges={ANDROID ? edgesBeside(navigationBar, ALL_BUT_TOP) : undefined}
            onLayout={onLayout}
        >
            {ANDROID && (
                <SafeAreaView
                    style={{ backgroundColor: reading ? "black" : Color.primaryDark }}
                    edges={edgesBeside(statusBar, TOP)}
                />
            )}
            <View style={styles.content}>{children}</View>
            <StatusBar style={ANDROID ? "light" : "auto"} />
            {/* No `hidden` here: readerScreen shows and hides the bar, also again when the app comes back to the front. */}
            {ANDROID && <NavigationBar style={reading ? "light" : "dark"} />}
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({ content: { flex: 1 } });
