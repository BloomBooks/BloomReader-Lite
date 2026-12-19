/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import DeleteIcon from "@mui/icons-material/Delete";
import AppBar from "@mui/material/AppBar";
import IconButton from "@mui/material/IconButton";
import Toolbar from "@mui/material/Toolbar";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { useIntl } from "react-intl";

/**
 * The bar that covers the app bar while books are selected, as the existing Bloom Reader's action mode does. It shows
 * no title and no count. `onDelete` is given only when Delete applies, that is, when one book is selected.
 */
export function SelectionAppBar(props: {
    onClose: () => void;
    onDelete?: () => void;
}) {
    const intl = useIntl();
    return (
        <AppBar
            position="sticky"
            // A click on the bar is not a tap outside the rows.
            onClick={(e) => e.stopPropagation()}
        >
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
