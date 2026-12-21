import Snackbar from "@mui/material/Snackbar";
import { FunctionComponent, useSyncExternalStore } from "react";
import { useBackHandler } from "../api/useBackHandler";
import {
    dismissUserMessage,
    SNACKBAR_MS,
    subscribeToUserMessages,
    userMessages,
} from "../api/userMessages";
import { MessageDialog } from "./MessageDialog";

/**
 * Draws the messages that `showMessage` and `showProblem` give (see api/userMessages.ts): the oldest short message in a
 * snackbar at the bottom of the screen, until it goes by itself, and the oldest failure in a dialog, until the user
 * closes it with OK, a touch outside it or Back.
 */
export const UserMessages: FunctionComponent = () => {
    const messages = useSyncExternalStore(subscribeToUserMessages, userMessages);
    const snackbar = messages.find((m) => m.kind === "snackbar");
    const dialog = messages.find((m) => m.kind === "dialog");
    useBackHandler(dialog !== undefined, () => dialog && dismissUserMessage(dialog));
    return (
        <>
            {snackbar && (
                <Snackbar
                    // A new snackbar for each message, so that each shows for the whole time.
                    key={snackbar.id}
                    open
                    message={snackbar.text}
                    autoHideDuration={SNACKBAR_MS}
                    // Above the download strip, while it shows (see DownloadBar).
                    sx={{ marginBottom: "var(--download-strip-height, 0px)" }}
                    // A touch elsewhere does not take it away, as it does not take away an Android toast.
                    onClose={(_event, reason) => {
                        if (reason !== "clickaway") dismissUserMessage(snackbar);
                    }}
                />
            )}
            {dialog?.kind === "dialog" && (
                <MessageDialog
                    title={dialog.title}
                    message={dialog.text}
                    onOk={() => dismissUserMessage(dialog)}
                />
            )}
        </>
    );
};
