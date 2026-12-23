/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import DeleteIcon from "@mui/icons-material/Delete";
import ShareIcon from "@mui/icons-material/Share";
import AppBar from "@mui/material/AppBar";
import IconButton from "@mui/material/IconButton";
import Toolbar from "@mui/material/Toolbar";
import { Color } from "bloom-reader-shared/constants/Color";
import { useIntl } from "react-intl";

/**
 * The bar that covers the app bar while books are selected, as the existing Bloom Reader's action mode does. It shows
 * no title and no count. `onShare` is given only when the backend can share books, and `onDelete` only when Delete
 * applies, that is, when one item is selected.
 */
export function SelectionAppBar(props: {
    onClose: () => void;
    onShare?: () => void;
    onDelete?: () => void;
}) {
    const intl = useIntl();
    return (
        <AppBar position="sticky">
            <Toolbar
                css={css`
                    background-color: ${Color.primary};
                `}
            >
                <IconButton
                    color="inherit"
                    edge="start"
                    aria-label={intl.formatMessage({ id: "close" })}
                    onClick={props.onClose}
                >
                    <ArrowBackIcon />
                </IconButton>
                <div
                    css={css`
                        flex: 1;
                    `}
                />
                {/* The existing Bloom Reader's menu has Share before Delete. */}
                {props.onShare && (
                    <IconButton
                        color="inherit"
                        aria-label={intl.formatMessage({ id: "share" })}
                        onClick={props.onShare}
                    >
                        <ShareIcon />
                    </IconButton>
                )}
                {props.onDelete && (
                    <IconButton
                        color="inherit"
                        aria-label={intl.formatMessage({ id: "delete" })}
                        onClick={props.onDelete}
                    >
                        <DeleteIcon />
                    </IconButton>
                )}
            </Toolbar>
        </AppBar>
    );
}
