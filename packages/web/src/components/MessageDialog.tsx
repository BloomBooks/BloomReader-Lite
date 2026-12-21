import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import { FunctionComponent } from "react";
import { useIntl } from "react-intl";

/**
 * An alert with a message and OK, and a title when `title` is given,, as the existing Bloom Reader's AlertDialogs, and Cancel when `onCancel` is
 * given. Closing it in any other way, such as by touching outside it, cancels it when it has Cancel, and otherwise
 * counts as OK, as the existing Bloom Reader's "Select Bloom directory" opens the folder picker however it is closed.
 */
export const MessageDialog: FunctionComponent<{
    title?: string;
    message: string;
    onOk: () => void;
    onCancel?: () => void;
}> = ({ title, message, onOk, onCancel }) => {
    const intl = useIntl();
    return (
        <Dialog open onClose={onCancel ?? onOk}>
            {title && <DialogTitle>{title}</DialogTitle>}
            <DialogContent>
                <DialogContentText>{message}</DialogContentText>
            </DialogContent>
            <DialogActions>
                {onCancel && (
                    <Button onClick={onCancel}>{intl.formatMessage({ id: "cancel" })}</Button>
                )}
                <Button onClick={onOk}>{intl.formatMessage({ id: "ok" })}</Button>
            </DialogActions>
        </Dialog>
    );
};
