import {
    emptyStoredCollection,
    StoredCollection,
} from "@shared/books/storedCollection";
import React, { RefObject } from "react";
import WebView from "react-native-webview";

export type BloomContextType = {
    drawerLockMode: "unlocked" | "locked-closed";
    setDrawerLockMode: (lockMode: "unlocked" | "locked-closed") => void;
    // Follows every change to the collection; see subscribeToCollectionChanges in models/BookCollection.ts.
    bookCollection: StoredCollection;
    activeWebviewRef?: RefObject<WebView<object> | null>;
};

export const BloomContext = React.createContext<BloomContextType>({
    drawerLockMode: "unlocked",
    setDrawerLockMode: () => {},
    bookCollection: emptyStoredCollection(),
    // Note: Not valid to do "useRef(undefined)" here, it'll throw an error (Cannot read property 'useRef' of null)
    // Probably because it's not in a function component (can't call hooks outside function components).
    // Instead, you need the whole ref to be undefined (i.e. ref = undefined, rather than ref.current = undefined).
});
