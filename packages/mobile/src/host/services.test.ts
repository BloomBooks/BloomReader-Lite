import type { StoredCollection } from "bloom-reader-shared/books/storedCollection";
import { expect, test, vi } from "vite-plus/test";

const { listeners, injectJavaScript } = vi.hoisted(() => ({
    listeners: [] as ((collection: unknown) => void)[],
    injectJavaScript: vi.fn((_script: string) => {}),
}));
vi.mock("../models/BookCollection", () => ({
    subscribeToCollectionChanges: (listener: (collection: unknown) => void) => listeners.push(listener),
}));
vi.mock("../storage/sdCard", () => ({ isReadInPlace: () => false }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));
vi.mock("expo-file-system", () => ({ File: class {} }));
// The other services, whose devices need the phone.
vi.mock("../util/bloomReaderAndroid", () => ({ bloomReaderAndroid: null }));
vi.mock("../reader/consoleErrors", () => ({ createConsoleErrorReporter: () => ({}) }));
vi.mock("../reader/readerScreen", () => ({ createReaderScreen: () => ({}) }));
vi.mock("../storage/downloads", () => ({ createDownloadService: () => ({}) }));
vi.mock("../storage/bloomFolder", () => ({ createBloomFolder: () => ({}) }));
vi.mock("../storage/bloomFolderDevice", () => ({ bloomFolderDevice: {} }));
vi.mock("../storage/lostBooks", () => ({ createLostBooksFinder: () => ({}), lostBooksDevice: () => ({}) }));
vi.mock("../storage/openFiles", () => ({ createFileOpener: () => ({}) }));
vi.mock("../storage/wifiReceive", () => ({ createWifiReceiver: () => ({}), wifiDevice: () => ({}) }));
vi.mock("../util/ErrorLog", () => ({ writeToErrorLog: () => {} }));

import { transport } from "./services";

test("each change to the collection goes to the book list's page, with ids in place of paths", () => {
    transport.setWebView({ injectJavaScript });
    const collection: StoredCollection = {
        books: [{ filepath: "file:///books/Owl.bloompub", title: "Owl", allTitles: {}, features: [], modifiedAt: 1 }],
        shelves: [],
    };
    for (const listener of listeners) listener(collection);
    expect(injectJavaScript).toHaveBeenCalledOnce();
    const script = injectJavaScript.mock.calls[0][0];
    expect(script).toContain("collectionChanged");
    expect(script).toContain("Owl");
    expect(script).not.toContain("file:///");
});
