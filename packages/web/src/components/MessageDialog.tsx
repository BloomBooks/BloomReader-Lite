import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import { FunctionComponent, ReactNode } from "react";
import { useIntl } from "react-intl";

/**
 * An alert with a message and OK, and a title when `title` is given,, as the existing Bloom Reader's AlertDialogs, and Cancel when `onCancel` is
 * given. Closing it in any other way, such as by touching outside it, cancels it when it has Cancel, and otherwise
 * counts as OK, as the existing Bloom Reader's "Select Bloom directory" opens the folder picker however it is closed.
 * `children`, such as a picture, show below the message.
 */
export const MessageDialog: FunctionComponent<{
    title?: string;
    message: string;
    onOk: () => void;
    onCancel?: () => void;
    children?: ReactNode;
}> = ({ title, message, onOk, onCancel, children }) => {
    const intl = useIntl();
    return (
        <Dialog open onClose={onCancel ?? onOk}>
            {title && <DialogTitle>{title}</DialogTitle>}
            <DialogContent>
                <DialogContentText>{message}</DialogContentText>
                {children}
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
