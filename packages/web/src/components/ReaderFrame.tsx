/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import {
    readBloomPlayerMessage,
    ToBloomPlayerMessage,
} from "bloom-reader-shared/toBackend/bloomPlayerMessages";
import { FunctionComponent, useEffect, useEffectEvent, useRef } from "react";
import { backend } from "../api/backend";
import { useBackHandler } from "../api/useBackHandler";
import { warn } from "../api/warn";

/**
 * Bloom Player, showing a book, in a frame that covers the whole book list, which stays loaded underneath with its
 * scroll position and its shelf. Bloom Player posts its messages to this page (`window.parent.postMessage`); this
 * passes them on to the backend, and closes the book on Bloom Player's Back. Android's Back closes it too, and so does
 * the backend's `closeBook`. The book list closes it with `onClose`, which must tell the backend `bookClosed`. The book list
 * keys each ReaderFrame by its book, so that each book's frame starts afresh.
 *
 * Bloom Player's frame is the same origin as the book list. In the mobile and desktop apps the book's files, and the
 * frames of its activities, come from an origin of their own, so a script in such a frame cannot reach the book list's
 * objects. A script file that a book brings for Bloom Player to run in its own page can.
 */
export const ReaderFrame: FunctionComponent<{
    /** Bloom Player's page, with the book in its query. */
    url: string;
    onClose: () => void;
}> = ({ url, onClose }) => {
    const frameRef = useRef<HTMLIFrameElement>(null);

    const close = useEffectEvent(onClose);
    useBackHandler("book", true, onClose);

    // An effect, because Bloom Player's messages, the backend's events and the page's visibility come from outside
    // React. A plain useEffect rather than useMountEffect, because React lets only an Effect call `close`, an Effect Event;
    // it runs once, since the book list gives each book a ReaderFrame of its own.
    useEffect(() => {
        const receive = (event: MessageEvent) => {
            // Only what Bloom Player's frame posted. Other frames, such as a book's activities, post to their own parent.
            if (!frameRef.current || event.source !== frameRef.current.contentWindow) return;
            const message = readBloomPlayerMessage(event.data);
            if (!message) return;
            const methods = backend().methods;
            switch (message.messageType) {
                case "backButtonClicked":
                    close();
                    break;
                case "sendAnalytics":
                    methods
                        .trackEvent({ event: message.event, params: message.params })
                        .catch(warn("Could not send Bloom Player's analytics event."));
                    break;
                case "updateBookProgressReport":
                    methods
                        .updateReadingReport({ event: message.event, params: message.params })
                        .catch(warn("Could not keep the reading report."));
                    break;
                case "logError":
                    console.error(`[Bloom Player] ${message.message}`);
                    break;
                case "reportBookProperties":
                    methods
                        .setBookOrientation({ canRotate: message.canRotate, landscape: message.landscape })
                        .catch(warn("Could not set the book's orientation."));
                    break;
                case "showNavBar":
                case "hideNavBar":
                    methods
                        .setNavBarShowing({ showing: message.messageType === "showNavBar" })
                        .catch(warn("Could not show or hide the navigation bar."));
                    break;
            }
        };
        window.addEventListener("message", receive);
        // As in the existing Bloom Reader, Bloom Player pauses while the app is not in front and resumes when it
        // returns: while the page is hidden, and while a backend says that the app is not active, which it can be with
        // the page showing (split screen, a dialog over the app). Each change is posted once.
        let appActive = true;
        let paused = false;
        const updatePaused = () => {
            const pause = document.visibilityState === "hidden" || !appActive;
            if (pause === paused) return;
            paused = pause;
            postTo(
                frameRef.current,
                pause ? { messageType: "control", pause: true } : { messageType: "control", resume: true }
            );
        };
        document.addEventListener("visibilitychange", updatePaused);
        const stopActive = backend().on("appActive", ({ active }) => {
            appActive = active;
            updatePaused();
        });
        const stopClosing = backend().on("closeBook", () => close());
        const stopResizes = passSizeOn(frameRef.current);
        return () => {
            stopResizes();
            window.removeEventListener("message", receive);
            document.removeEventListener("visibilitychange", updatePaused);
            stopActive();
            stopClosing();
        };
    }, []);

    // Once Bloom Player's page has loaded, its console's errors go to the app's log, as the book list's own do. As in
    // the existing Bloom Reader, what the book's activities store for their pages (`storePageData`, such as a quiz's
    // answers) is not kept, so each opening of the book starts them empty.
    // Reaching into the frame's console needs the frame to be this page's origin, which it is in the app's WebView.
    const loaded = () => {
        // A keyboard starts in the book, not in the list that it covers.
        frameRef.current?.focus();
        const frameWindow = frameRef.current?.contentWindow;
        try {
            if (frameWindow) passErrorsOn(frameWindow);
        } catch (e) {
            console.warn("Bloom Player's errors cannot be logged: its frame is not this page's origin.", e);
        }
    };

    return (
        <iframe
            ref={frameRef}
            src={url}
            title="Bloom Player"
            allow="autoplay; fullscreen"
            onLoad={loaded}
            css={css`
                position: fixed;
                top: 0;
                left: 0;
                width: 100vw;
                height: 100vh;
                border: none;
                /* Over MUI's app bar and drawer (1100, 1200) and under its dialogs and snackbars (1300, 1400), so that the
                   app's messages show over the book, as the existing Bloom Reader's toasts do. */
                z-index: 1250;
                background: black;
            `}
        />
    );
};

/** How long the system has to tell Bloom Player's window of a new size, in milliseconds. */
const RESIZE_EVENT_WAIT = 100;

/**
 * Gives Bloom Player's window a "resize" event when its frame has changed size and the system sent none, and returns a
 * function that stops it. Bloom Player fits the page to its window on that event, and iOS can turn the screen without
 * sending one, which leaves a landscape book at the size it had while the screen was upright. An event that the system
 * did send is not repeated, because Bloom Player lays the whole page out again on each one, and on an iPhone it also
 * loads the page's activity again.
 */
function passSizeOn(frame: HTMLIFrameElement | null): () => void {
    // Android WebViews before Chrome 64 have no ResizeObserver, and send the event themselves.
    if (!frame || typeof ResizeObserver === "undefined") return () => {};
    const size = () => `${frame.clientWidth}x${frame.clientHeight}`;
    // The first size is no change, although a ResizeObserver reports it too.
    let sizeOfLastEvent = size();
    // Once the page has loaded, because the window that the frame starts with loses its listeners then.
    frame.addEventListener("load", () => {
        frame.contentWindow?.addEventListener("resize", () => {
            sizeOfLastEvent = size();
        });
    });
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(() => {
        clearTimeout(timeout);
        timeout = setTimeout(() => {
            if (size() === sizeOfLastEvent) return;
            // Here as well as in the listener, which is not there yet when the screen turns while the page loads.
            sizeOfLastEvent = size();
            frame.contentWindow?.dispatchEvent(new Event("resize"));
        }, RESIZE_EVENT_WAIT);
    });
    observer.observe(frame);
    return () => {
        clearTimeout(timeout);
        observer.disconnect();
    };
}

/** Posts a message to Bloom Player, which listens on its window and reads the message as JSON. */
function postTo(frame: HTMLIFrameElement | null, message: ToBloomPlayerMessage) {
    frame?.contentWindow?.postMessage(JSON.stringify(message), "*");
}

/**
 * Logs in this page, at the level "error", each error that the frame's page logs or does not catch, so that the
 * native host's bridge script passes it on to the app's error log. An Error from the frame is not an `instanceof`
 * this page's Error, so it goes as its stack.
 */
function passErrorsOn(frameWindow: Window) {
    const asText = (value: unknown) =>
        typeof value === "object" && value !== null && "message" in value
            ? String((value as Error).stack ?? (value as Error).message)
            : value;
    const report = (...values: unknown[]) => console.error("[Bloom Player]", ...values.map(asText));
    const frameConsole = (frameWindow as Window & typeof globalThis).console;
    const ownError = frameConsole.error.bind(frameConsole);
    frameConsole.error = (...values: unknown[]) => {
        ownError(...values);
        report(...values);
    };
    frameWindow.addEventListener("error", (event) => report("Uncaught error:", event.error ?? event.message));
    frameWindow.addEventListener("unhandledrejection", (event) =>
        report("Unhandled promise rejection:", event.reason)
    );
}
