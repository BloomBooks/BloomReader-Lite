import { SCRIPT_LAST_LINE } from "@shared/bridge/webView";

export class WebviewUtil {
    // Pieces of beforeContentLoaded's script, which work only inside it (they call its postToNative).
    private static JavaScriptInjections = {
        // SPIKE (player frame): the page's bridge transport takes this function once, as it starts, and removes it
        // (see createWebViewPageTransport). window.postMessage stays the browser's own, so that what Bloom Player posts
        // from its frame to this page arrives as a "message" event, which the book list passes on.
        PostMessageWorkaround: `
window.bloomReaderPostToNative = (data) =>
    postToNative(typeof data === "string" ? data : JSON.stringify(data));`,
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
        console = {
            ...console,
            log: (msg, ...optionalParams) => customLogger('log', msg, ...optionalParams),
            debug: (msg, ...optionalParams) => customLogger('debug', msg, ...optionalParams),
            info: (msg, ...optionalParams) => customLogger('info', msg, ...optionalParams),
            warn: (msg, ...optionalParams) => customLogger('warn', msg, ...optionalParams),
            error: (msg, ...optionalParams) => customLogger('error', msg, ...optionalParams),
        };
        // Errors that the page does not catch go to native as errors, for the app's error log.
        const describeUncaught = (error) => (error instanceof Error ? errorText(error) : String(error));
        window.addEventListener("error", (event) =>
            customLogger('error', "Uncaught error: " + describeUncaught(event.error || event.message)));
        window.addEventListener("unhandledrejection", (event) =>
            customLogger('error', "Unhandled promise rejection: " + describeUncaught(event.reason)));`,
        // Bloom Library sends messages to the app through an object that the Android Bloom Reader provides. Its go_home
        // becomes a bridge request for showBookList, whose response the page never gets (see webViewDeliveryScript).
        // Any other message goes as it came, and the app drops it.
        BloomLibraryMessages: `
        window.ParentProxy = {
            postMessage: (messageType) =>
                window.ReactNativeWebView.postMessage(JSON.stringify(messageType === "go_home"
                    ? { kind: "request", id: "library-" + Date.now(), method: "showBookList" }
                    : { messageType })),
        };`,
    };

    /**
     * The script that goes into every page before its content loads. The app's own pages (file://) get the bridge,
     * which sends each message wrapped with the app's token as `{ bridgeToken, message }` (see receiveMessage's
     * unwrap). The token is held only in this script's closure, so the page's own code cannot read it from a global.
     * A remote page such as Bloom Library gets only ParentProxy, so the app does not replace the page's own
     * window.postMessage and console, and its messages carry no token. Bloom Player must not see ParentProxy,
     * because it would then use it in place of window.postMessage.
     * @param bridgeToken The app's secret (see bridgeToken.ts). Never log the script that this returns.
     */
    public static beforeContentLoaded(bridgeToken: string): string {
        return `
if (window.location.protocol === "file:") {
const postToNative = (message) =>
    window.ReactNativeWebView.postMessage(JSON.stringify({ bridgeToken: ${JSON.stringify(bridgeToken)}, message }));
${WebviewUtil.JavaScriptInjections.PostMessageWorkaround}
${WebviewUtil.JavaScriptInjections.PassConsoleLoggingToNative}
} else {
${WebviewUtil.JavaScriptInjections.BloomLibraryMessages}
}
${SCRIPT_LAST_LINE}`;
    }

    public static log(
        logLevel: string,
        message: any,
        ...optionalParams: any[]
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
}
