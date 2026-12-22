import * as Linking from "expo-linking";
import { FunctionComponent, useEffect, useMemo, useState } from "react";
import { BackHandler, Button, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";
import { nativeIntl } from "../l10n/nativeIntl";
import { restartApp } from "../util/restartApp";
import { haveCurrentWebView } from "../util/webViewVersion";

// These screens show where a WebView cannot: their text is drawn by React Native.

/** Says that the app could not start, in place of the book list. */
export const StartupFailed: FunctionComponent = () => {
    const intl = useMemo(() => nativeIntl(), []);
    return (
        <View style={styles.screen}>
            <View style={styles.space} />
            <Text style={styles.text}>
                {intl.formatMessage({ id: "app.startup.failed" })}
            </Text>
            <View style={styles.space} />
        </View>
    );
};

/** Says that Bloom Library could not be loaded, over its WebView and under its bar, whose Back still works. */
export const LibraryUnavailable: FunctionComponent = () => {
    const intl = useMemo(() => nativeIntl(), []);
    return (
        <View style={[StyleSheet.absoluteFill, styles.screen, styles.centered]}>
            <Text style={styles.text}>
                {intl.formatMessage({ id: "app.library.offline" })}
            </Text>
        </View>
    );
};

// A page that only reports the WebView's user agent. An old WebView gets ReactNativeWebView only after the page's own
// script has run, so the script waits for it. It is ES5, which any WebView runs.
const USER_AGENT_PAGE = `<script>
(function report() {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(navigator.userAgent);
    else setTimeout(report, 50);
})();
</script>`;

/**
 * Checks, when the app starts, that the device's WebView is new enough, as the existing Bloom Reader does, and when it is
 * not, covers the app with the existing Bloom Reader's screen that asks the user to update it. As there, Back shows
 * the app underneath.
 */
export const WebViewVersionCheck: FunctionComponent = () => {
    const [state, setState] = useState<"checking" | "current" | "too-old">("checking");

    // An effect, because Android's Back button is outside React. While the screen shows, Back closes it.
    useEffect(() => {
        if (state !== "too-old") return;
        const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
            setState("current");
            return true;
        });
        return () => subscription.remove();
    }, [state]);

    if (state === "checking")
        return (
            <WebView
                style={styles.probe}
                source={{ html: USER_AGENT_PAGE }}
                onMessage={(event) =>
                    setState(haveCurrentWebView(event.nativeEvent.data) ? "current" : "too-old")
                }
            />
        );
    return state === "too-old" ? <NeedNewerWebView /> : null;
};

const NeedNewerWebView: FunctionComponent = () => {
    const intl = useMemo(() => nativeIntl(), []);
    return (
        <View style={[StyleSheet.absoluteFill, styles.screen]}>
            <View style={styles.space} />
            <Text
                style={styles.text}
                onPress={() =>
                    Linking.openURL("market://details?id=com.google.android.webview").catch((e) =>
                        console.warn("Could not open the Play Store.", e)
                    )
                }
            >
                {intl.formatMessage(
                    { id: "need_newer_webview" },
                    // As in the existing Bloom Reader, the whole text opens the Play Store, and its link shows as one.
                    { a: (chunks) => <Text style={styles.link}>{chunks}</Text> }
                )}
            </Text>
            <View style={[styles.space, styles.centered]}>
                <Button
                    title={intl.formatMessage({ id: "restart" })}
                    // A new WebView is loaded only by a new process, so the app starts again in one, as the existing
                    // Bloom Reader's Restart does.
                    onPress={restartApp}
                />
            </View>
        </View>
    );
};

// From the existing Bloom Reader's activity_need_newer_web_view2.xml.
const styles = StyleSheet.create({
    screen: {
        flex: 1,
        backgroundColor: "white",
    },
    space: {
        flex: 1,
    },
    centered: {
        alignItems: "center",
        justifyContent: "center",
    },
    text: {
        color: "#000000",
        fontSize: 18,
        padding: 12,
        textAlign: "center",
    },
    // The existing Bloom Reader's setLinkTextColor, and Android's underline for a link.
    link: {
        color: "#0000EE",
        textDecorationLine: "underline",
    },
    probe: {
        position: "absolute",
        width: 1,
        height: 1,
        opacity: 0,
    },
});
