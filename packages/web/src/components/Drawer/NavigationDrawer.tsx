/** @jsxImportSource @emotion/react **/
import LibraryBooksIcon from "@mui/icons-material/LibraryBooks";
import ShareIcon from "@mui/icons-material/Share";
import UsbIcon from "@mui/icons-material/Usb";
import WifiIcon from "@mui/icons-material/Wifi";
import Divider from "@mui/material/Divider";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import SwipeableDrawer from "@mui/material/SwipeableDrawer";
import type { LostBooks } from "bloom-reader-shared/dist/bridge/contract";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import type { BookOrShelf } from "bloom-reader-shared/dist/models/BookOrShelf";
import {
    FunctionComponent,
    ReactNode,
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";
import { useIntl } from "react-intl";
import aboutBloom from "../../about/about_bloom.txt?raw";
import aboutReader from "../../about/about_reader.txt?raw";
import aboutSil from "../../about/about_sil.txt?raw";
import releaseNotes from "../../about/release_notes.txt?raw";
import { backend } from "../../api/backend";
import { showToast } from "../../api/showToast";
import { MessageDialog } from "../MessageDialog";
import { AboutDialog } from "./AboutDialog";
import { DrawerHeader } from "./DrawerHeader";
import { ReadingStatsStatus } from "./ReadingStatsStatus";
import { ReceiveWifiDialog } from "./ReceiveWifiDialog";
import { ShareAppDialog } from "./ShareAppDialog";
import { formatVersionText } from "./versionText";

/** Opens an email app with the error log, for the Bloom team, or says that it could not. */
function emailErrorLog(failedMessage: string) {
    backend()
        .methods.emailErrorLog()
        .catch((e) => {
            console.warn("Could not email the error log.", e);
            showToast(failedMessage);
        });
}

/** Tells the native host, so that Android's Back button closes the drawer or its dialog instead of leaving the app. */
function reportShowing(showing: boolean) {
    backend()
        .methods.setDrawerOpen({ open: showing })
        .catch((e) => console.warn("Could not report the drawer.", e));
}

/**
 * The alert before the folder picker, for "Receive books via USB" or "Find lost books". As in the existing Bloom Reader,
 * the picker opens however the alert is dismissed: OK, a touch outside it, or Back.
 */
interface FolderAlert {
    message: string;
    pick: () => void;
}

interface DrawerItem {
    label: string;
    icon?: ReactNode;
    /** The About or Release Notes text that the item shows. */
    text?: string;
    /** What the item does, when it shows no text. An item with neither belongs to a feature still to come. */
    action?: () => void;
}

/**
 * The navigation drawer, as in the existing Bloom Reader: its header, and its items in the same order. The items whose
 * features this app does not have yet are disabled.
 *
 * It closes when the user taps outside it, swipes it away, presses Android's Back button (the backend sends
 * `closeDrawer`) or chooses an item. Back also closes the dialog that an item opened.
 */
export const NavigationDrawer: FunctionComponent<{
    open: boolean;
    /** The app's version, once the backend has said it. */
    appVersion?: string;
    onOpen: () => void;
    onClose: () => void;
    /** Shows the system's file picker, for "Open BloomPUB file" and "Open BloomBundle file". */
    onOpenFile: () => void;
    /** The screen that "Receive books via WiFi" opened has closed, and this book was the last to arrive while it showed. */
    onWifiBookReceived: (item: BookOrShelf) => void;
    /** A search for lost books, from "Find lost books" or "Receive books via USB", ended. */
    onLostBooks: (result: LostBooks) => void;
}> = ({ open, appVersion, onOpen, onClose, onOpenFile, onWifiBookReceived, onLostBooks }) => {
    const intl = useIntl();
    const versionText =
        appVersion &&
        formatVersionText(appVersion, new Date(__BUILD_DATE__), intl.locale);
    // The About dialog, "wifi" for the screen that receives books over WiFi, "shareApp" for the dialog that shares the
    // app, "usbReady" for the one that says that books may come over USB, or the alert before the folder picker, that
    // an item opened.
    const [dialog, setDialog] = useState<DrawerItem | FolderAlert | "wifi" | "shareApp" | "usbReady">();
    const isFolderAlert = (d: typeof dialog): d is FolderAlert => typeof d === "object" && "pick" in d;
    // The last book to arrive over WiFi since the screen opened.
    const lastWifiBook = useRef<BookOrShelf | undefined>(undefined);
    // As in the existing Bloom Reader, the last book that arrived is announced when the screen closes.
    const closeDialog = useCallback(() => {
        setDialog(undefined);
        const book = lastWifiBook.current;
        lastWifiBook.current = undefined;
        if (book) onWifiBookReceived(book);
    }, [onWifiBookReceived]);
    // Closes the dialog, and the alert before the folder picker opens the picker, however it is dismissed.
    const dismissDialog = useCallback(() => {
        closeDialog();
        if (isFolderAlert(dialog)) dialog.pick();
    }, [closeDialog, dialog]);

    // The drawer, or the dialog that one of its items opened.
    const showing = open || dialog !== undefined;
    // What the host was last told. The host starts out believing that nothing is showing, so the effect skips its
    // first run.
    const reported = useRef(false);
    // An effect, because the native host is outside React.
    useEffect(() => {
        if (showing === reported.current) return;
        reported.current = showing;
        reportShowing(showing);
    }, [showing]);

    // An effect, because Back is pressed in the native host, outside React. Back closes the dialog first, and on the
    // alert before the folder picker, opens the picker.
    useEffect(() => {
        if (!showing) return;
        return backend().on("closeDrawer", () => (dialog ? dismissDialog() : onClose()));
    }, [showing, dialog, dismissDialog, onClose]);

    // Searches the Bloom folder, or with `pickFolder` the folder that the user picks, for books to add.
    const importLostBooks = (pickFolder: boolean) =>
        backend()
            .methods.importLostBooks({ pickFolder })
            .then((result) => {
                onLostBooks(result);
                return result;
            });
    const warnSearchFailed = (e: unknown) => console.warn("Could not search for lost books.", e);
    const warnCheckFailed = (e: unknown) => console.warn("Could not check the Bloom folder.", e);

    // As in the existing Bloom Reader's GetFromBloomFolder: with access to the Bloom folder, the app is ready; without,
    // a folder that does not exist yet cannot be chosen; otherwise an alert says to choose it in the folder picker.
    const receiveOverUsb = () =>
        backend()
            .methods.getOldBloomFolder()
            .then(({ exists, hasAccess }) => {
                if (hasAccess) setDialog("usbReady");
                else if (!exists) showToast(intl.formatMessage({ id: "please_send_book" }));
                else
                    setDialog({
                        message: intl.formatMessage({ id: "request_bloom_permission_usb" }),
                        pick: receiveFromPickedFolder,
                    });
            })
            .catch(warnCheckFailed);
    // As in the existing Bloom Reader, the app is ready once the user has picked a folder.
    const receiveFromPickedFolder = () =>
        importLostBooks(true)
            .then((result) => {
                if (result.outcome === "searched") setDialog("usbReady");
            })
            .catch(warnSearchFailed);

    // As in the existing Bloom Reader, "Find lost books" searches the Bloom folder at once when it may, and otherwise
    // asks for it with the alert and the folder picker, whether or not the folder exists. A search that added nothing
    // and failed at nothing says "No lost books found."
    const findLostBooksIn = (pickFolder: boolean) =>
        importLostBooks(pickFolder)
            .then((result) => {
                if (result.outcome === "searched" && !result.newest && result.failed.length === 0)
                    showToast(intl.formatMessage({ id: "no_lost_books_found" }));
            })
            .catch(warnSearchFailed);
    const findLostBooks = () =>
        backend()
            .methods.getOldBloomFolder()
            .then(({ hasAccess }) => {
                if (hasAccess) findLostBooksIn(false);
                else
                    setDialog({
                        message: intl.formatMessage({ id: "request_bloom_permission_lost" }),
                        pick: () => findLostBooksIn(true),
                    });
            })
            .catch(warnCheckFailed);

    const getBooks: DrawerItem[] = [
        {
            label: intl.formatMessage({ id: "receive_books_over_wifi" }),
            icon: <WifiIcon />,
            action: () => setDialog("wifi"),
        },
        {
            label: intl.formatMessage({ id: "receive_books_over_usb" }),
            icon: <UsbIcon />,
            action: receiveOverUsb,
        },
        {
            label: intl.formatMessage({ id: "share_app" }),
            icon: <ShareIcon />,
            action: () => setDialog("shareApp"),
        },
        // Both show the same picker, of every kind of file, as in the existing Bloom Reader.
        {
            label: intl.formatMessage({ id: "open_bloompub_file" }),
            icon: <LibraryBooksIcon />,
            action: onOpenFile,
        },
        {
            label: intl.formatMessage({ id: "open_bloombundle_file" }),
            icon: <LibraryBooksIcon />,
            action: onOpenFile,
        },
        {
            label: intl.formatMessage({ id: "find_lost_books" }),
            icon: <LibraryBooksIcon />,
            action: findLostBooks,
        },
    ];
    const about: DrawerItem[] = [
        {
            label: intl.formatMessage({ id: "release_notes" }),
            text: releaseNotes,
        },
        {
            label: intl.formatMessage({ id: "about_bloom_reader" }),
            // It starts with the version and build date, when the app can say them.
            text: versionText ? `${versionText}\n\n${aboutReader}` : aboutReader,
        },
        {
            label: intl.formatMessage({ id: "about_bloom" }),
            text: aboutBloom,
        },
        { label: intl.formatMessage({ id: "about_sil" }), text: aboutSil },
        // The existing Bloom Reader has no such item (see "Deliberate differences" in docs/android-reference).
        {
            label: intl.formatMessage({ id: "app.drawer.emailErrorLog" }),
            action: () => emailErrorLog(intl.formatMessage({ id: "app.drawer.emailErrorLogFailed" })),
        },
    ];

    const itemsJsx = (items: DrawerItem[]) =>
        items.map((item) => (
            <ListItemButton
                key={item.label}
                disabled={!item.text && !item.action}
                onClick={() => {
                    onClose();
                    if (item.action) item.action();
                    else setDialog(item);
                }}
            >
                {item.icon && (
                    <ListItemIcon sx={{ color: Color.primaryDark }}>
                        {item.icon}
                    </ListItemIcon>
                )}
                <ListItemText primary={item.label} />
            </ListItemButton>
        ));

    return (
        <>
            <SwipeableDrawer
                // The start edge, as in the existing Bloom Reader: the right in a right-to-left UI language, which
                // setUpUiLanguage sets on <html> before the app renders.
                anchor={document.documentElement.dir === "rtl" ? "right" : "left"}
                open={open}
                onOpen={onOpen}
                onClose={onClose}
                // A closed drawer leaves the page, as the existing Bloom Reader's drawer leaves the screen, so that
                // nothing hidden in it is found by a screen reader or a search for the page's dialogs.
                ModalProps={{ keepMounted: false }}
                sx={{
                    "& .MuiDrawer-paper": {
                        // Android's DrawerLayout leaves at least 64dp of the screen uncovered.
                        width: "min(350px, calc(100% - 64px))",
                        color: Color.primaryDark,
                    },
                }}
            >
                <DrawerHeader versionText={versionText} />
                <List>{itemsJsx(getBooks)}</List>
                <Divider />
                <List>{itemsJsx(about)}</List>
                <Divider />
                <List>
                    <ReadingStatsStatus />
                </List>
            </SwipeableDrawer>
            {dialog === "wifi" ? (
                <ReceiveWifiDialog
                    onBookReceived={(item) => {
                        lastWifiBook.current = item;
                    }}
                    onClose={closeDialog}
                />
            ) : dialog === "shareApp" ? (
                <ShareAppDialog onClose={closeDialog} />
            ) : dialog === "usbReady" ? (
                <MessageDialog
                    title={intl.formatMessage({ id: "receive_books_over_usb" })}
                    message={intl.formatMessage({ id: "ready_to_receive_usb" })}
                    onOk={closeDialog}
                />
            ) : isFolderAlert(dialog) ? (
                <MessageDialog
                    title={intl.formatMessage({ id: "select_bloom_directory" })}
                    message={dialog.message}
                    onOk={dismissDialog}
                />
            ) : (
                dialog?.text && (
                    <AboutDialog title={dialog.label} text={dialog.text} onClose={closeDialog} />
                )
            )}
        </>
    );
};
