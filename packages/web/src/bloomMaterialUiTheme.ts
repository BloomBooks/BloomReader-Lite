import { createTheme } from "@mui/material/styles";
import { Color } from "bloom-reader-shared/dist/constants/Color";

// Should match @UIFontStack in bloomWebFonts.less
export const kUiFontStack = "NotoSans, Roboto, sans-serif";

// the value that gets us to the 4.5 AA ratio depends on the background.
// So the "aside"/features right-panel color effects this.
//const AACompliantBloomBlue = "#177c8a";

export const lightTheme = createTheme({
    palette: {
        // primary: { main: kBloomBlue },
        primary: { main: Color.bloomRed },
        secondary: { main: Color.bloomPurple },
        warning: { main: Color.bloomGold },
        text: { disabled: Color.bloomDisabledText },
        action: {
            disabled: Color.bloomDisabledText,
            disabledOpacity: Color.bloomDisabledOpacity,
        },
    },
    typography: {
        fontSize: 12,
        fontFamily: kUiFontStack,
        h6: {
            fontSize: "1rem",
        },
    },
    components: {
        MuiLink: {
            variants: [
                {
                    props: { variant: "body1" },
                    style: {
                        variantMapping: {
                            h6: "h1",
                        },
                    },
                },
            ],
        },

        MuiTooltip: {
            styleOverrides: {
                tooltip: {
                    backgroundColor: Color.bloomBlueTextBackground,
                    fontSize: "12px",
                    fontWeight: "normal",
                    padding: "10px",
                    a: {
                        color: "white",
                        textDecorationColor: "white",
                    },
                },
                arrow: {
                    color: Color.bloomBlueTextBackground,
                },
            },
        },
        // As the existing Bloom Reader's AppTheme sets android:textAllCaps to false, no button is put in capitals
        // unless it asks for them, as the download strip's buttons do.
        MuiButton: {
            styleOverrides: {
                root: { textTransform: "none" },
            },
        },
        MuiDialogTitle: {
            styleOverrides: {
                root: {
                    backgroundColor: Color.dialogTopBottomGray,
                    "& h6": { fontWeight: "bold" },
                },
            },
        },
        MuiDialogActions: {
            styleOverrides: {
                root: {
                    backgroundColor: Color.dialogTopBottomGray,
                },
            },
        },
        MuiCheckbox: {
            styleOverrides: {
                root: {
                    color: Color.bloomBlue,
                },
            },
        },
    },
});

// Starting with the lightTheme, make any changes.
export const darkTheme = createTheme(lightTheme, {
    palette: {
        background: {
            default: Color.primaryDark,
        },
        text: {
            // the only place I *know* this is currently used is the refresh button in the BloomPub publish preview panel
            secondary: Color.greyOnDarkColor,
        },
    },
});
