import type { LostBooks } from "bloom-reader-shared/dist/bridge/contract";
import type { BookOrShelf } from "bloom-reader-shared/dist/models/BookOrShelf";
import { useState } from "react";
import { BloomReaderAppBar } from "../BookList/AppBar";
import { NavigationDrawer } from "./NavigationDrawer";

/**
 * The top-level app bar and its navigation drawer. Whether the drawer is open is kept here, so that opening it does not
 * render the book list again.
 */
export function AppBarWithDrawer({
    onOpenFile,
    onWifiBookReceived,
    onLostBooks,
}: {
    onOpenFile: () => void;
    onWifiBookReceived: (item: BookOrShelf) => void;
    onLostBooks: (result: LostBooks) => void;
}) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <BloomReaderAppBar onMenu={() => setOpen(true)} />
            <NavigationDrawer
                open={open}
                onOpen={() => setOpen(true)}
                onClose={() => setOpen(false)}
                onOpenFile={onOpenFile}
                onWifiBookReceived={onWifiBookReceived}
                onLostBooks={onLostBooks}
            />
        </>
    );
}
