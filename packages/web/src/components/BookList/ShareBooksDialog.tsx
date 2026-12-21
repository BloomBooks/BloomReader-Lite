/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import MenuBookIcon from "@mui/icons-material/MenuBook";
import PhoneAndroidIcon from "@mui/icons-material/PhoneAndroid";
import CircularProgress from "@mui/material/CircularProgress";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { useIntl } from "react-intl";
import { DialogColumn } from "../DialogColumn";
import { TransferPicture } from "../TransferPicture";

/**
 * The dialog that shows while a shelf, or several items, are written into a bundle to share, as the existing Bloom
 * Reader's ShareShelfDialogFragment: a picture of books going from one phone to another, a spinner and Cancel. Closing
 * it in any way cancels.
 */
export function ShareBooksDialog(props: { onCancel: () => void }) {
    const intl = useIntl();
    return (
        <DialogColumn onClose={props.onCancel} closeLabel={intl.formatMessage({ id: "cancel" })}>
            <TransferPicture
                label={intl.formatMessage({ id: "app.share.booksPicture" })}
                css={css`
                    padding: 10px 40px 20px;
                `}
            >
                <PhoneAndroidIcon />
                <MenuBookIcon />
                <ArrowForwardIcon />
                <PhoneAndroidIcon />
            </TransferPicture>
            <CircularProgress
                css={css`
                    margin-bottom: 70px;
                    color: ${Color.primaryDark};
                `}
            />
        </DialogColumn>
    );
}
