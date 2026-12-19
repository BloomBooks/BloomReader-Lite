/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import MenuBookIcon from "@mui/icons-material/MenuBook";
import PhoneAndroidIcon from "@mui/icons-material/PhoneAndroid";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { useIntl } from "react-intl";

/**
 * The dialog that shows while a shelf, or several items, are written into a bundle to share, as the existing Bloom
 * Reader's ShareShelfDialogFragment: a picture of books going from one phone to another, a spinner and Cancel. Closing
 * it in any way cancels.
 */
export function ShareBooksDialog(props: { onCancel: () => void }) {
    const intl = useIntl();
    return (
        <Dialog open onClose={props.onCancel}>
            <div
                css={css`
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    padding: 4px;
                `}
            >
                <div
                    role="img"
                    aria-label={intl.formatMessage({ id: "app.share.booksPicture" })}
                    css={css`
                        display: flex;
                        align-items: center;
                        gap: 8px;
                        padding: 10px 40px 20px;
                        color: ${Color.primaryDark};
                        svg {
                            font-size: 48px;
                        }
                    `}
                >
                    <PhoneAndroidIcon />
                    <MenuBookIcon />
                    <ArrowForwardIcon />
                    <PhoneAndroidIcon />
                </div>
                <CircularProgress
                    css={css`
                        margin-bottom: 70px;
                        color: ${Color.primaryDark};
                    `}
                />
                <Button
                    onClick={props.onCancel}
                    css={css`
                        align-self: flex-end;
                        color: ${Color.bloomRed};
                    `}
                >
                    {intl.formatMessage({ id: "cancel" })}
                </Button>
            </div>
        </Dialog>
    );
}
