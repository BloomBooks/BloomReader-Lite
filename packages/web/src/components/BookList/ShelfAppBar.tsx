/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ShelvesIcon from "@mui/icons-material/Shelves";
import AppBar from "@mui/material/AppBar";
import IconButton from "@mui/material/IconButton";
import Toolbar from "@mui/material/Toolbar";
import {
    shelfCssColor,
    shelfForegroundColor,
} from "bloom-reader-shared/dist/books/shelfColor";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { Shelf, shelfName } from "bloom-reader-shared/dist/models/BookOrShelf";
import { useIntl } from "react-intl";
import { deviceLanguage } from "../../l10n/deviceLanguage";

/**
 * The shelf screen's app bar, as the existing Bloom Reader's ShelfActivity sets it up: the shelf's colour, an up arrow
 * in place of the drawer toggle, the bookshelf icon in place of the logo, and the shelf's name, all three in black or
 * white (see shelfForegroundColor). A colour that the existing Bloom Reader could not read leaves the usual bar colour.
 */
export function ShelfAppBar(props: { shelf: Shelf; onBack: () => void }) {
    const intl = useIntl();
    const foreground = shelfForegroundColor(props.shelf.color);
    return (
        <AppBar position="sticky">
            <Toolbar
                data-testid="shelf-app-bar"
                css={css`
                    color: ${foreground};
                `}
                style={{
                    backgroundColor:
                        shelfCssColor(props.shelf.color) ?? Color.primary,
                }}
            >
                <IconButton
                    color="inherit"
                    edge="start"
                    aria-label={intl.formatMessage({ id: "app.shelf.navigateUp" })}
                    onClick={props.onBack}
                    sx={{ mr: 2 }}
                >
                    <ArrowBackIcon />
                </IconButton>
                {/* The existing Bloom Reader's bookshelf icon is 38dp by 34dp, with 10px after it. */}
                <ShelvesIcon
                    aria-hidden
                    css={css`
                        width: 38px;
                        height: 34px;
                        padding-inline-end: 10px;
                    `}
                />
                {/* textAppearanceSearchResultTitle: 18sp. */}
                <span
                    css={css`
                        margin-inline-start: 5px;
                        font-size: 18px;
                    `}
                >
                    {shelfName(props.shelf, deviceLanguage())}
                </span>
            </Toolbar>
        </AppBar>
    );
}
