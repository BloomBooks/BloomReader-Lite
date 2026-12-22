import { FunctionComponent } from "react";
import { useBackHandler } from "../api/useBackHandler";
import { MessageDialog } from "./MessageDialog";
import { UseThisFolderPicture } from "./UseThisFolderPicture";

/**
 * The existing Bloom Reader's alert before the system's folder picker: a message that says which folder to choose, with
 * the USE THIS FOLDER picture below it. OK opens the picker. Without `onCancel`, closing the alert in any way, Android's
 * Back included, counts as OK, as the existing Bloom Reader's "Select Bloom directory" opens the picker however it is
 * closed; with it, the alert has Cancel, and Back cancels.
 */
export const FolderAlert: FunctionComponent<{
    title: string;
    message: string;
    onOk: () => void;
    onCancel?: () => void;
}> = ({ title, message, onOk, onCancel }) => {
    useBackHandler(true, onCancel ?? onOk);
    return (
        <MessageDialog title={title} message={message} onOk={onOk} onCancel={onCancel}>
            <UseThisFolderPicture />
        </MessageDialog>
    );
};
