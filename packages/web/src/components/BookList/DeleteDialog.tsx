import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import {
    BookOrShelf,
    displayName,
    isShelf,
    shelfName,
} from "bloom-reader-shared/dist/models/BookOrShelf";
import { FormattedMessage } from "react-intl";
import { deviceLanguage } from "../../l10n/deviceLanguage";

/**
 * The existing Bloom Reader's "Delete from device?" for one book or one shelf. For a shelf, `itemCount` counts the shelf
 * and everything that deleting it deletes. Its negative button is Android's `android.R.string.no`, whose English text is
 * "Cancel". Closing the dialog in any other way cancels too.
 */
export function DeleteDialog(props: {
    item: BookOrShelf;
    itemCount: number;
    onCancel: () => void;
    onDelete: () => void;
}) {
    // As in the existing Bloom Reader, a shelf is named here by its label, never by a `title` in its file.
    const name = isShelf(props.item)
        ? shelfName(props.item, deviceLanguage())
        : displayName(props.item);
    return (
        <Dialog open onClose={props.onCancel}>
            <DialogTitle>
                <FormattedMessage id="deleteConfirmation" />
            </DialogTitle>
            <DialogContent>
                <DialogContentText>
                    {!isShelf(props.item) ? (
                        <FormattedMessage
                            id="deleteExplanationBook"
                            values={{ 1: name }}
                        />
                    ) : props.itemCount === 1 ? (
                        <FormattedMessage
                            id="deleteExplanationEmptyShelf"
                            values={{ 1: name }}
                        />
                    ) : (
                        <FormattedMessage
                            id="deleteExplanationShelf"
                            values={{ 1: props.itemCount, 2: name }}
                        />
                    )}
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
