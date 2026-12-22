import {
    bookRequestMessage,
    isSameBookVersion,
    parseAdvertisement,
    protocolProblem,
} from "bloom-reader-shared/books/wifiTransfer";
import type { FileImport, WifiProgress } from "bloom-reader-shared/bridge/contract";
import { describeError } from "bloom-reader-shared/bridge/envelope";
import { requireOptionalNativeModule } from "expo";
import { File } from "expo-file-system";
import type { AppStateStatus } from "react-native";
import { Locations } from "../constants/Locations";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import { wifiDeviceName } from "../util/deviceDetails";
import { errorWithStack, logError } from "../util/ErrorLog";
import { newCacheFolder, safeUnlink } from "../util/FileUtil";
import { fileIn } from "../util/Path";

/** A book that arrived whole over WiFi, which Bloom Editor has not yet been answered about. */
export type ArrivedBook = {
    /** The URI of the book's file. */
    uri: string;
    /** Answers Bloom Editor: "success" when the book was added to the collection, and "failure" when it was not. */
    answer: (added: boolean) => void;
};

/** What the WiFi receiver needs from the device. Tests give it a fake. Paths and URIs are file:// URLs. */
export type WifiDevice = {
    /** The name of the WiFi network that the phone is on, null when the phone is a hotspot, undefined for neither. */
    network: () => string | null | undefined;
    /** Starts listening for advertisements, and calls `onAdvertisement` with each packet's text and sender. */
    listen: (onAdvertisement: (message: string, senderAddress: string) => void) => void;
    stopListening: () => void;
    /** The path of the file in the books folder for a book of this title, if there is one. */
    bookFileFor: (title: string) => string | undefined;
    /** The text of the `version.txt` entry in a book file, or undefined when it has none. Rejects for a damaged book. */
    versionOf: (bookPath: string) => Promise<string | undefined>;
    /**
     * Starts the HTTP server that takes the book: `receiving` when a book starts to arrive, then `received` with the
     * book, or with undefined when it did not arrive whole, which the server has then answered "failure".
     */
    startFileServer: (events: {
        receiving: () => void;
        received: (book: ArrivedBook | undefined) => void;
    }) => void;
    /** Stops taking books. A book that arrived whole can still be answered. */
    stopFileServer: () => void;
    /** The phone's address and name, for the request. */
    deviceAddress: () => string;
    deviceName: () => string;
    /** Sends the request packet to the computer at an address. */
    sendRequest: (address: string, message: string) => Promise<void>;
    /** Adds the book file at a URI to the collection, as a file that another app sent is added. */
    importBook: (uri: string) => Promise<FileImport>;
    /** Deletes a book that arrived, once it has been added or refused. */
    remove: (uri: string) => void;
};

// The existing Bloom Reader ignores this many advertisements after it asks for a book, to give the transfer time to start.
const ADVERTISEMENTS_TO_SKIP_AFTER_REQUEST = 3;

/** One stretch of listening, from start or return to the foreground until stop or the background. */
type Run = {
    /** Whether a book is arriving, or being added. Advertisements are ignored meanwhile. */
    gettingBook: boolean;
    /** Whether an advertisement is being checked against the book on the phone. Others are ignored meanwhile. */
    checking: boolean;
    addsToSkip: number;
    reportedVersionProblem: boolean;
    /** The titles reported as up to date, or received, which are not reported as up to date again. */
    announced: Set<string>;
    /** The title of the book asked for last. */
    requestedTitle?: string;
    serverRunning: boolean;
};

/**
 * Receives books from Bloom Editor over WiFi, as the existing Bloom Reader's NewBookListenerService does: it listens
 * for advertisements, asks for each book that the phone lacks or has in another version, and adds each one that
 * arrives to the collection. It answers Bloom Editor "success" only once the book is added, where the existing Bloom
 * Reader answers as soon as the file has arrived whole.
 *
 * It reports each step for the screen's progress text. It stops listening while the app is in the background, and
 * starts again, from the top, when the app returns.
 */
export function createWifiReceiver(d: WifiDevice, report: (progress: WifiProgress) => void) {
    // Whether the screen wants books, and whether the app is in the background.
    let wanted = false;
    let inBackground = false;
    let run: Run | undefined;

    function begin() {
        const network = d.network();
        if (network === undefined) {
            report({ step: "noWifi" });
            return;
        }
        report({ step: "looking", network });
        const r: Run = {
            gettingBook: false,
            checking: false,
            addsToSkip: 0,
            reportedVersionProblem: false,
            announced: new Set(),
            serverRunning: false,
        };
        run = r;
        try {
            d.listen((message, senderAddress) => void advertised(r, message, senderAddress));
        } catch (e) {
            console.warn(`[wifiReceive] Could not listen for books: ${describeError(e)}`);
            run = undefined;
        }
    }

    function halt() {
        if (!run) return;
        const r = run;
        run = undefined;
        d.stopListening();
        if (r.serverRunning) d.stopFileServer();
    }

    async function advertised(r: Run, message: string, senderAddress: string) {
        if (run !== r || r.gettingBook || r.checking) return;
        if (r.addsToSkip > 0) {
            r.addsToSkip--;
            return;
        }
        const advertisement = parseAdvertisement(message);
        if (!advertisement) return;
        const { title, version, sender } = advertisement;
        const problem = protocolProblem(advertisement.protocolVersion);
        if (problem) {
            if (!r.reportedVersionProblem) report({ step: problem });
            r.reportedVersionProblem = true;
            return;
        }
        r.checking = true;
        try {
            const bookPath = d.bookFileFor(title);
            // A damaged book on the phone has no version to compare, so the one advertised takes its place.
            const versionTxt = bookPath === undefined ? undefined : await d.versionOf(bookPath).catch(() => undefined);
            if (run !== r) return;
            if (versionTxt !== undefined && isSameBookVersion(versionTxt, version)) {
                if (!r.announced.has(title)) report({ step: "alreadyHave", title });
                r.announced.add(title);
                return;
            }
            report({ step: "requesting", title, sender, newVersion: bookPath !== undefined });
            r.addsToSkip = ADVERTISEMENTS_TO_SKIP_AFTER_REQUEST;
            r.requestedTitle = title;
            if (!r.serverRunning) {
                d.startFileServer({
                    receiving: () => receiving(r),
                    received: (book) => void received(r, book),
                });
                r.serverRunning = true;
            }
            await d.sendRequest(senderAddress, bookRequestMessage(d.deviceAddress(), d.deviceName()));
        } catch (e) {
            // The next advertisement after the ones skipped asks again.
            console.warn(`[wifiReceive] Could not ask for ${title}: ${describeError(e)}`);
        } finally {
            r.checking = false;
        }
    }

    function receiving(r: Run) {
        if (run !== r) return;
        r.gettingBook = true;
        report({ step: "downloading" });
    }

    async function received(r: Run, book: ArrivedBook | undefined) {
        d.stopFileServer();
        r.serverRunning = false;
        let result: FileImport | undefined;
        if (book) {
            try {
                result = await d.importBook(book.uri);
            } catch (e) {
                logError(`[wifiReceive] Could not add the book: ${errorWithStack(e)}`);
            } finally {
                // Also when the screen has closed: the book is added all the same, and Bloom Editor waits for the answer.
                book.answer(result?.outcome === "added");
                d.remove(book.uri);
            }
        }
        r.gettingBook = false;
        if (run !== r) return;
        if (result?.outcome === "added") {
            // Its advertisements are not reported as up to date, since the screen has said that it arrived.
            if (r.requestedTitle !== undefined) r.announced.add(r.requestedTitle);
            report({ step: "done", item: result.item });
        } else {
            report({ step: "failed" });
        }
    }

    return {
        /** Starts listening, for the screen that has just opened. */
        start(): void {
            halt();
            wanted = true;
            inBackground = false;
            begin();
        },
        /** Stops listening, when the screen closes. */
        stop(): void {
            wanted = false;
            halt();
        },
        /** Stops listening while the app is in the background, and starts again when it returns. */
        appStateChanged(state: AppStateStatus): void {
            if (state === "background" && !inBackground) {
                inBackground = true;
                halt();
            } else if (state === "active" && inBackground) {
                inBackground = false;
                if (wanted) begin();
            }
        },
    };
}

export type WifiReceiver = ReturnType<typeof createWifiReceiver>;

type NativeEvents = {
    onAdvertisement: (event: { message: string; senderAddress: string }) => void;
    onFileReceiving: (event: { server: number }) => void;
    onFileReceived: (event: { server: number; uri: string | null }) => void;
};

type NativeWifiBookTransfer = {
    addListener<E extends keyof NativeEvents>(event: E, listener: NativeEvents[E]): { remove(): void };
    wifiName(): string | null;
    hotspotEnabled(): boolean;
    deviceAddress(): string;
    startListening(): void;
    stopListening(): void;
    sendBookRequest(address: string, message: string): Promise<void>;
    startFileServer(folderUri: string): number;
    answerBook(server: number, added: boolean): void;
    stopFileServer(keepArrivedBook: boolean): void;
};

// modules/wifi-book-transfer, which only Android has.
function nativeModule(): NativeWifiBookTransfer {
    const native = requireOptionalNativeModule<NativeWifiBookTransfer>("WifiBookTransfer");
    if (!native) throw new Error("This device cannot receive books over WiFi.");
    return native;
}

/** The device that receives books over WiFi, which adds the books that arrive with `importBook`. */
export function wifiDevice(importBook: WifiDevice["importBook"]): WifiDevice {
    let advertisements: { remove(): void } | undefined;
    let serverEvents: { remove(): void }[] = [];
    // The running server's folder, until a book arrives in it; the book then owns the folder, which remove() deletes.
    let serverFolder: string | undefined;
    return {
        network: () => {
            const native = nativeModule();
            const name = native.wifiName();
            if (name !== null) return name;
            return native.hotspotEnabled() ? null : undefined;
        },
        listen: (onAdvertisement) => {
            const native = nativeModule();
            advertisements?.remove();
            advertisements = native.addListener("onAdvertisement", ({ message, senderAddress }) =>
                onAdvertisement(message, senderAddress)
            );
            native.startListening();
        },
        stopListening: () => {
            advertisements?.remove();
            advertisements = undefined;
            nativeModule().stopListening();
        },
        // As in the existing Bloom Reader, which looks for each of its book extensions in turn.
        bookFileFor: (title) =>
            [".bloompub", ".bloomd"]
                .map((extension) => fileIn(Locations.BooksFolder, title + extension))
                .find((path) => new File(path).exists),
        versionOf: async (bookPath) =>
            (await bloomReaderAndroid?.zipEntryText(bookPath, "version.txt")) ?? undefined,
        startFileServer: ({ receiving, received }) => {
            const native = nativeModule();
            serverEvents.forEach((s) => s.remove());
            // Each server writes into a folder of its own, so that a stopped server's book, which may still be being added
            // and is then deleted, is never the file that a later server is writing.
            const folder = newCacheFolder("wifi");
            serverFolder = folder;
            // The native module delivers events after this call returns, so none is missed. Only this server's events
            // count: one that was stopped may still report the book that it was taking.
            const server = native.startFileServer(folder);
            serverEvents = [
                native.addListener("onFileReceiving", (event) => {
                    if (event.server === server) receiving();
                }),
                native.addListener("onFileReceived", (event) => {
                    if (event.server !== server) return;
                    const uri = event.uri;
                    if (!uri) {
                        received(undefined);
                        return;
                    }
                    serverFolder = undefined;
                    received({ uri, answer: (added) => native.answerBook(server, added) });
                }),
            ];
        },
        stopFileServer: () => {
            serverEvents.forEach((s) => s.remove());
            serverEvents = [];
            // A server whose book the receiver got keeps that book's connection, for the receiver's answer. Any other book
            // that arrived whole has nobody to add it, such as one whose event comes after this.
            nativeModule().stopFileServer(serverFolder === undefined);
            // A server that took no book leaves nothing in the cache.
            if (serverFolder !== undefined) safeUnlink(serverFolder);
            serverFolder = undefined;
        },
        deviceAddress: () => nativeModule().deviceAddress(),
        deviceName: wifiDeviceName,
        sendRequest: (address, message) => nativeModule().sendBookRequest(address, message),
        importBook,
        // With the server's folder, which holds only that book.
        remove: (uri) => safeUnlink(uri.slice(0, uri.lastIndexOf("/"))),
    };
}
