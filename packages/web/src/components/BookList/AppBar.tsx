/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import MenuIcon from "@mui/icons-material/Menu";
import AppBar from "@mui/material/AppBar";
import IconButton from "@mui/material/IconButton";
import Toolbar from "@mui/material/Toolbar";
import { useIntl } from "react-intl";
import { darkTheme } from "../../bloomMaterialUiTheme";

/** The book list's app bar at the top level, with the button that opens the navigation drawer. */
export function BloomReaderAppBar({ onMenu }: { onMenu: () => void }) {
    const intl = useIntl();
    return (
        <AppBar position="sticky">
            <Toolbar
                css={css`
                    background-color: ${darkTheme.palette.background
                        .default};
                `}
            >
                <IconButton
                    color="inherit"
                    aria-label={intl.formatMessage({ id: "navigation_drawer_open" })}
                    onClick={onMenu}
                    edge="start"
                    sx={{ mr: 2 }}
                >
                    <MenuIcon />
                </IconButton>
                <img
                    src="./bloom-reader-against-dark.png"
                    css={css`
                        // The size of the existing Bloom Reader's logo, bloom_against_dark.xml.
                        width: 179px;
                        height: 46px;
                    `}
                />
            </Toolbar>
        </AppBar>
    );
}
