/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import MenuIcon from "@mui/icons-material/Menu";
import AppBar from "@mui/material/AppBar";
import IconButton from "@mui/material/IconButton";
import Toolbar from "@mui/material/Toolbar";
import { useCallback, useRef, useState } from "react";
import { useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { darkTheme } from "../../bloomMaterialUiTheme";
import { NavigationDrawer } from "../Drawer/NavigationDrawer";

/** Tells the native host, so that Android's Back button closes the drawer instead of leaving the app. */
function reportDrawerOpen(open: boolean) {
    backend()
        .methods.setDrawerOpen({ open })
        .catch((e) => console.warn("Could not report the drawer.", e));
}

export function BloomReaderAppBar() {
    const intl = useIntl();
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [appVersion, setAppVersion] = useState<string>();
    const askedForVersion = useRef(false);

    // Both tell the host. The drawer can only open or close through these, so the host always knows its state.
    const openDrawer = useCallback(() => {
        setDrawerOpen(true);
        reportDrawerOpen(true);
        // The drawer's header shows the app's version. If the backend cannot say it, the header shows "Bloom Reader".
        if (askedForVersion.current) return;
        askedForVersion.current = true;
        backend()
            .methods.getAppVersion()
            .then((result) => setAppVersion(result.version))
            .catch((e) => console.warn("Could not get the app's version.", e));
    }, []);
    const closeDrawer = useCallback(() => {
        setDrawerOpen(false);
        reportDrawerOpen(false);
    }, []);

    return (
        <>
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
                        onClick={openDrawer}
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
            <NavigationDrawer
                open={drawerOpen}
                appVersion={appVersion}
                onOpen={openDrawer}
                onClose={closeDrawer}
            />
        </>
    );
}
