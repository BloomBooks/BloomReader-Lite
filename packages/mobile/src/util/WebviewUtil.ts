import { IS_APP_PAGE, SCRIPT_LAST_LINE } from "bloom-reader-shared/bridge/webView";
import { MODERN_BROWSER_TEST } from "../reader/consoleErrors";

// Pieces of the injected scripts. GivePageItsPost and PassConsoleLoggingToNative work only inside appScript,
// because they use its postToNative.
const JavaScriptInjections = {
    // The page's bridge transport takes this function off the window as it starts, or when bridgeReady is called
    // (see createWebViewPageTransport). window.postMessage stays the browser's own, so that what Bloom Player posts
    // from its frame to the book list arrives there as a "message" event.
    GivePageItsPost: `
window.bloomReaderPostToNative = postToNative;`,
    PassConsoleLoggingToNative: `
        // An Error as text: its name, message and stack. JSON.stringify gives an Error as {}.
        const errorText = (error) => {
            const heading = error.name + ": " + error.message;
            if (!error.stack) return heading;
            // V8 starts the stack with the heading.
            return error.stack.indexOf(heading) === 0 ? error.stack : heading + "\\n" + error.stack;
        };
        const customLogger = (logLevel, message, ...optionalParams) => {
            if (message instanceof Error) message = errorText(message);
            optionalParams = optionalParams.map((param) => (param instanceof Error ? errorText(param) : param));
            postToNative(JSON.stringify({ kind: 'event', method: 'consoleLog', params: { logLevel, message, optionalParams } }));
        }
        console = Object.assign({}, console, {
            log: (msg, ...optionalParams) => customLogger('log', msg, ...optionalParams),
            debug: (msg, ...optionalParams) => customLogger('debug', msg, ...optionalParams),
            info: (msg, ...optionalParams) => customLogger('info', msg, ...optionalParams),
            warn: (msg, ...optionalParams) => customLogger('warn', msg, ...optionalParams),
            error: (msg, ...optionalParams) => customLogger('error', msg, ...optionalParams),
        });
        // Errors that the page does not catch go to native as errors, for the app's error log.
        const describeUncaught = (error) => (error instanceof Error ? errorText(error) : String(error));
        // A WebView too old for the page's modern build fails to load it, and the page then runs its legacy build.
        // @vitejs/plugin-legacy sets __vite_is_modern_browser, before the page's load event, where the modern build can
        // run. So an error in the modern build's files, or in the plugin's data: tests, waits for that answer.
        const isInModernBuild = (file) => ${MODERN_BROWSER_TEST}.test(file) ||
            Array.from(document.querySelectorAll('script[type="module"][src]')).some((script) => script.src === file);
        window.addEventListener("error", (event) => {
            const report = () => customLogger('error', "Uncaught error: " + describeUncaught(event.error || event.message));
            const reportIfModern = () => { if (window.__vite_is_modern_browser) report(); };
            if (!isInModernBuild(event.filename || "")) report();
            else if (document.readyState === "complete") reportIfModern();
            else window.addEventListener("load", reportIfModern);
        });
        window.addEventListener("unhandledrejection", (event) =>
            customLogger('error', "Unhandled promise rejection: " + describeUncaught(event.reason)));`,
    // Bloom Library sends messages to the app through an object that the Android Bloom Reader provides. Its go_home
    // becomes a bridge request for showBookList, and its close_keyboard one for closeKeyboard, whose responses the
    // page never gets (see webViewDeliveryScript). Any other message goes as it came, and the app drops it. On iOS,
    // where no app can hide the keyboard of a WebView's page, the script takes the focus from the field instead.
    bloomLibraryMessages: (os: string) => `
        window.ParentProxy = {
            postMessage: (messageType) => {${os === "ios" ? `
                if (messageType === "close_keyboard") {
                    if (document.activeElement) document.activeElement.blur();
                    return;
                }` : ""}
                const method = messageType === "go_home" ? "showBookList"
                    : messageType === "close_keyboard" ? "closeKeyboard"
                    : undefined;
                window.ReactNativeWebView.postMessage(JSON.stringify(method
                    ? { kind: "request", id: "library-" + Date.now(), method }
                    : { messageType }));
            },
        };`,
};

/**
 * The script that goes into each page of the app's WebView, which shows the book list, before its content loads.
 * react-native-webview puts it only into the page's main frame, not into the frame in which the book list shows
 * Bloom Player. The app's own pages (IS_APP_PAGE) get the bridge, which sends each message wrapped with the app's token
 * as `{ bridgeToken, message }` (see receiveMessage's unwrap). The token is held only in this script's closure, so
 * the page's own code cannot read it from a global. Any other page gets nothing, so it keeps its own console, and
 * never sees the token.
 *
 * react-native-webview runs this as the page starts to load. An old Android System WebView, such as Chrome 69,
 * starts the new page later than that, so the script runs in the page before it and is lost. The host therefore
 * runs it again when each page has loaded. The script does nothing in a page where it has already run, and when it
 * runs late in one of the app's pages, it tells the page's transport (createWebViewPageTransport), which has kept
 * the page's messages until then. It is ES2016, which the oldest WebView that the app supports (Chrome 54) parses.
 * @param bridgeToken The app's secret (see bridgeToken.ts). Never log the script that this returns.
 */
export function appScript(bridgeToken: string): string {
    return `
if (!window.bloomReaderBridgeReady) {
window.bloomReaderBridgeReady = true;
if (${IS_APP_PAGE}) {
const postToNative = (message) =>
    window.ReactNativeWebView.postMessage(JSON.stringify({ bridgeToken: ${JSON.stringify(bridgeToken)}, message }));
${JavaScriptInjections.GivePageItsPost}
${JavaScriptInjections.PassConsoleLoggingToNative}
if (window.bloomReader && typeof window.bloomReader.bridgeReady === "function") {
    window.bloomReader.bridgeReady();
}
}
}
${SCRIPT_LAST_LINE}`;
}

/**
 * The script that goes into each page of Bloom Library's WebView before its content loads: only ParentProxy, as
 * the existing Bloom Reader gives it. It holds no token, and it leaves the page's own window.postMessage and
 * console alone. The app's WebView never gets ParentProxy, because Bloom Player would then use it in place of
 * posting to the book list. Like appScript, the host runs it again when each page has loaded, and it does nothing in a
 * page where it has already run.
 * @param os The platform, as React Native's `Platform.OS` gives it.
 */
export function libraryScript(os: string): string {
    return `
if (!window.bloomReaderBridgeReady) {
window.bloomReaderBridgeReady = true;
${JavaScriptInjections.bloomLibraryMessages(os)}
}
${SCRIPT_LAST_LINE}`;
}

/** Logs a message of the page's console in the app's own console, at the same level. */
export function logAtLevel(
    logLevel: string,
    message: unknown,
    ...optionalParams: unknown[]
) {
    switch (logLevel) {
        case "debug":
            console.debug(message, ...optionalParams);
            break;
        case "info":
            console.info(message, ...optionalParams);
            break;
        case "warn":
            console.warn(message, ...optionalParams);
            break;
        case "error":
            console.error(message, ...optionalParams);
            break;
        case "log":
        default:
            console.log(message, ...optionalParams);
            break;
    }
}
