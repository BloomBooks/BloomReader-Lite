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
import type { AppFeature, LostBooks, MethodResult } from "bloom-reader-shared/dist/bridge/contract";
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
import { showMessage, showProblem } from "../../api/userMessages";
import { useBackHandler } from "../../api/useBackHandler";
import { warn } from "../../api/warn";
import { MessageDialog } from "../MessageDialog";
import { UseThisFolderPicture } from "../UseThisFolderPicture";
import { AboutDialog } from "./AboutDialog";
import { DrawerHeader } from "./DrawerHeader";
import { ReceiveWifiDialog } from "./ReceiveWifiDialog";
import { ShareAppDialog } from "./ShareAppDialog";
import { StatsIdDialog } from "./StatsIdDialog";
import { StatsLines } from "./StatsLines";
import { formatVersionText } from "./versionText";

/** Opens an email app with the error log, for the Bloom team, or says that it could not. */
function emailErrorLog(failedMessage: string) {
    backend()
        .methods.emailErrorLog()
        .catch((e) => {
            console.warn("Could not email the error log.", e);
            showMessage(failedMessage);
        });
}

/**
 * The dialog that an item opened: an About or Release Notes text; the alert before the folder picker, for "Receive
 * books via USB" or "Find lost books", which as in the existing Bloom Reader opens the picker however it is dismissed
 * (OK, a touch outside it, or Back); the screen that receives books over WiFi; the dialog that shares the app; or the
 * one that says that books may come over USB; or the analytics' Stats ID dialog.
 */
type DrawerDialog =
    | { kind: "text"; title: string; text: string }
    | { kind: "folderAlert"; message: string; pick: () => void }
    | { kind: "wifi" }
    | { kind: "shareApp" }
    | { kind: "usbReady" }
    | { kind: "statsId" };

interface DrawerItem {
    label: string;
    /** The feature that the item needs, which it is left out without (see the contract's `getAppVersion`). */
    feature?: AppFeature;
    icon?: ReactNode;
    /** The About or Release Notes text that the item shows. */
    text?: string;
    /** What the item does, when it shows no text. An item with neither belongs to a feature still to come. */
    action?: () => void;
}

/**
 * The navigation drawer, as in the existing Bloom Reader: its header, and its items in the same order. The items whose
 * features this app does not have yet are disabled. The items whose features the backend lacks are left out, as is the
 * line about the reading stats; until the backend has said which it has, they are left out too.
 *
 * It closes when the user taps outside it, swipes it away, presses Android's Back button or chooses an item. Back also
 * closes the dialog that an item opened.
 */
export const NavigationDrawer: FunctionComponent<{
    open: boolean;
    onOpen: () => void;
    onClose: () => void;
    /** Shows the system's file picker, for "Open BloomPUB file" and "Open BloomBundle file". */
    onOpenFile: () => void;
    /** The screen that "Receive books via WiFi" opened has closed, and this book was the last to arrive while it showed. */
    onWifiBookReceived: (item: BookOrShelf) => void;
    /** A search for lost books, from "Find lost books" or "Receive books via USB", ended. */
    onLostBooks: (result: LostBooks) => void;
}> = ({ open, onOpen, onClose, onOpenFile, onWifiBookReceived, onLostBooks }) => {
    const intl = useIntl();
    // The app's version, its features and its store page, once the backend has said them. If the backend cannot say
    // them, the header shows "Bloom Reader".
    const [appInfo, setAppInfo] = useState<MethodResult<"getAppVersion">>();
    const appVersion = appInfo?.version;
    const has = (feature: AppFeature) => appInfo?.features.includes(feature) ?? false;
    const askedForVersion = useRef(false);
    // An effect, because the version is in the backend, outside React. The drawer asks for it the first time it opens.
    useEffect(() => {
        if (!open || askedForVersion.current) return;
        askedForVersion.current = true;
        backend()
            .methods.getAppVersion()
            .then(setAppInfo)
            .catch(warn("Could not get the app's version."));
    }, [open]);
    // Whether the build has "Check Location Analytics", once the backend has said.
    const [showsLocationCheck, setShowsLocationCheck] = useState(false);
    const askedForLocationCheck = useRef(false);
    // An effect, because the build's kind is in the backend, outside React. The drawer asks the first time it opens.
    useEffect(() => {
        if (!open || askedForLocationCheck.current) return;
        askedForLocationCheck.current = true;
        backend()
            .methods.showsLocationCheck()
            .then((result) => setShowsLocationCheck(result.shown))
            .catch(warn("Could not ask whether the drawer has Check Location Analytics."));
    }, [open]);
    const versionText =
        appVersion &&
        formatVersionText(appVersion, new Date(__BUILD_DATE__), intl.locale);
    const [dialog, setDialog] = useState<DrawerDialog>();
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
        if (dialog?.kind === "folderAlert") dialog.pick();
    }, [closeDialog, dialog]);

    // While the drawer, or the dialog that one of its items opened, shows, Back closes the dialog first, and on the
    // alert before the folder picker, opens the picker.
    useBackHandler(open || dialog !== undefined, () => (dialog ? dismissDialog() : onClose()));

    // Searches the Bloom folder, or with `pickFolder` the folder that the user picks, for books to add.
    const importLostBooks = (pickFolder: boolean) =>
        backend()
            .methods.importLostBooks({ pickFolder })
            .then((result) => {
                onLostBooks(result);
                return result;
            });
    const warnSearchFailed = warn("Could not search for lost books.");
    const warnCheckFailed = warn("Could not check the Bloom folder.");

    // As in the existing Bloom Reader's GetFromBloomFolder: with access to the Bloom folder, the app is ready; without,
    // a folder that does not exist yet cannot be chosen; otherwise an alert says to choose it in the folder picker.
    const receiveOverUsb = () =>
        backend()
            .methods.getOldBloomFolder()
            .then(({ exists, hasAccess }) => {
                if (hasAccess) setDialog({ kind: "usbReady" });
                else if (!exists) showProblem(intl.formatMessage({ id: "please_send_book" }));
                else
                    setDialog({
                        kind: "folderAlert",
                        message: intl.formatMessage({ id: "request_bloom_permission_usb" }),
                        pick: receiveFromPickedFolder,
                    });
            })
            .catch(warnCheckFailed);
    // As in the existing Bloom Reader, the app is ready once the user has picked a folder.
    const receiveFromPickedFolder = () =>
        importLostBooks(true)
            .then((result) => {
                if (result.outcome === "searched") setDialog({ kind: "usbReady" });
            })
            .catch(warnSearchFailed);

    // As in the existing Bloom Reader, "Find lost books" searches the Bloom folder at once when it may, and otherwise
    // asks for it with the alert and the folder picker, whether or not the folder exists. A search that added nothing
    // and failed at nothing says "No lost books found."
    const findLostBooksIn = (pickFolder: boolean) =>
        importLostBooks(pickFolder)
            .then((result) => {
                if (result.outcome === "searched" && !result.newest && result.failed.length === 0)
                    showMessage(intl.formatMessage({ id: "no_lost_books_found" }));
            })
            .catch(warnSearchFailed);
    const findLostBooks = () =>
        backend()
            .methods.getOldBloomFolder()
            .then(({ hasAccess }) => {
                if (hasAccess) findLostBooksIn(false);
                else
                    setDialog({
                        kind: "folderAlert",
                        message: intl.formatMessage({ id: "request_bloom_permission_lost" }),
                        pick: () => findLostBooksIn(true),
                    });
            })
            .catch(warnCheckFailed);

    const getBooks: DrawerItem[] = [
        {
            label: intl.formatMessage({ id: "receive_books_over_wifi" }),
            feature: "receiveOverWifi",
            icon: <WifiIcon />,
            action: () => setDialog({ kind: "wifi" }),
        },
        {
            label: intl.formatMessage({ id: "receive_books_over_usb" }),
            feature: "receiveOverUsb",
            icon: <UsbIcon />,
            action: receiveOverUsb,
        },
        {
            label: intl.formatMessage({ id: "share_app" }),
            feature: "shareApp",
            icon: <ShareIcon />,
            action: () => setDialog({ kind: "shareApp" }),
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
            feature: "findLostBooks",
            icon: <LibraryBooksIcon />,
            action: findLostBooks,
        },
        // In English and without an icon, as in the existing Bloom Reader, which has it only in debug and alpha builds.
        ...(showsLocationCheck
            ? [
                  {
                      label: "Check Location Analytics",
                      action: () =>
                          backend()
                              .methods.checkLocationAnalytics()
                              .catch(warn("Could not check the location analytics.")),
                  },
              ]
            : []),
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
        items
            .filter((item) => !item.feature || has(item.feature))
            .map((item) => (
            <ListItemButton
                key={item.label}
                disabled={!item.text && !item.action}
                onClick={() => {
                    onClose();
                    if (item.action) item.action();
                    else if (item.text) setDialog({ kind: "text", title: item.label, text: item.text });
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
                    <StatsLines
                        readingStats={has("readingStats")}
                        onTripleTap={() => {
                            onClose();
                            setDialog({ kind: "statsId" });
                        }}
                    />
                </List>
            </SwipeableDrawer>
            {dialog?.kind === "wifi" ? (
                <ReceiveWifiDialog
                    onBookReceived={(item) => {
                        lastWifiBook.current = item;
                    }}
                    onClose={closeDialog}
                />
            ) : dialog?.kind === "shareApp" ? (
                <ShareAppDialog storeUrl={appInfo?.storeUrl} onClose={closeDialog} />
            ) : dialog?.kind === "statsId" ? (
                <StatsIdDialog onClose={closeDialog} />
            ) : dialog?.kind === "usbReady" ? (
                <MessageDialog
                    title={intl.formatMessage({ id: "receive_books_over_usb" })}
                    message={intl.formatMessage({ id: "ready_to_receive_usb" })}
                    onOk={closeDialog}
                />
            ) : dialog?.kind === "folderAlert" ? (
                <MessageDialog
                    title={intl.formatMessage({ id: "select_bloom_directory" })}
                    message={dialog.message}
                    onOk={dismissDialog}
                >
                    <UseThisFolderPicture />
                </MessageDialog>
            ) : (
                dialog?.kind === "text" && (
                    <AboutDialog title={dialog.title} text={dialog.text} onClose={closeDialog} />
                )
            )}
        </>
    );
};
