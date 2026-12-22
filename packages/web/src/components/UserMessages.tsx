import Snackbar from "@mui/material/Snackbar";
import { useMountEffect } from "bloom-reader-shared/util/useMountEffect";
import { FunctionComponent, useSyncExternalStore } from "react";
import { backend } from "../api/backend";
import { useBackHandler } from "../api/useBackHandler";
import {
    dismissUserMessage,
    showMessage,
    SNACKBAR_MS,
    subscribeToUserMessages,
    userMessages,
} from "../api/userMessages";
import { MessageDialog } from "./MessageDialog";

/**
 * Draws the messages that `showMessage` and `showProblem` give (see api/userMessages.ts): the oldest short message in a
 * snackbar at the bottom of the screen, until it goes by itself, and the oldest failure in a dialog, until the user
 * closes it with OK, a touch outside it or Back. The backend's messages (`showMessage` events) show as snackbars too.
 */
export const UserMessages: FunctionComponent = () => {
    const messages = useSyncExternalStore(subscribeToUserMessages, userMessages);
    const snackbar = messages.find((m) => m.kind === "snackbar");
    const dialog = messages.find((m) => m.kind === "dialog");
    useBackHandler("dialog", dialog !== undefined, () => dialog && dismissUserMessage(dialog));
    // Subscribes to the backend's messages, which come from outside React, for as long as the messages show.
    useMountEffect(() => backend().on("showMessage", ({ text }) => showMessage(text)));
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
