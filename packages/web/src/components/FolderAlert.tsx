import { FunctionComponent } from "react";
import { useBackHandler } from "../api/useBackHandler";
import { MessageDialog } from "./MessageDialog";
import { UseThisFolderPicture } from "./UseThisFolderPicture";

/**
 * The existing Bloom Reader's alert before the system's folder picker: a message that says which folder to choose, with
 * the USE THIS FOLDER picture below it. Closing the alert in any way, Android's Back included, counts as OK, which opens
 * the picker, as the existing Bloom Reader's "Select Bloom directory" opens the picker however it is closed.
 */
export const FolderAlert: FunctionComponent<{
    title: string;
    message: string;
    onOk: () => void;
}> = ({ title, message, onOk }) => {
    useBackHandler("dialog", true, onOk);
    return (
        <MessageDialog title={title} message={message} onOk={onOk}>
            <UseThisFolderPicture />
        </MessageDialog>
    );
};
