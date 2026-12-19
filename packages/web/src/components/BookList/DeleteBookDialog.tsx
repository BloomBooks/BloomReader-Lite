import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import { Book, displayName } from "bloom-reader-shared/dist/models/BookOrShelf";
import { FormattedMessage } from "react-intl";

/**
 * The existing Bloom Reader's "Delete from device?" for one book. Its negative button is Android's
 * `android.R.string.no`, whose English text is "Cancel". Closing the dialog in any other way cancels too.
 */
export function DeleteBookDialog(props: {
    book: Book;
    onCancel: () => void;
    onDelete: () => void;
}) {
    return (
        <Dialog open onClose={props.onCancel}>
            <DialogTitle>
                <FormattedMessage id="deleteConfirmation" />
            </DialogTitle>
            <DialogContent>
                <DialogContentText>
                    <FormattedMessage
                        id="deleteExplanationBook"
                        values={{ 1: displayName(props.book) }}
                    />
                </DialogContentText>
            </DialogContent>
            <DialogActions>
                <Button onClick={props.onCancel}>
                    <FormattedMessage id="cancel" />
                </Button>
                <Button onClick={props.onDelete}>
                    <FormattedMessage id="deleteConfirmButton" />
                </Button>
            </DialogActions>
        </Dialog>
    );
}
