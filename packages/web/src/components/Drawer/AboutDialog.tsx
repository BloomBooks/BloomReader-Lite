/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { FunctionComponent } from "react";
import { useIntl } from "react-intl";
import { findLinks } from "../../util/links";
import { ExternalLink } from "./ExternalLink";

/**
 * A dialog over the book list that shows one of the texts in src/about, with its web and email addresses as links, as
 * the existing Bloom Reader's About and Release Notes dialogs do.
 */
export const AboutDialog: FunctionComponent<{
    title: string;
    text: string;
    onClose: () => void;
}> = ({ title, text, onClose }) => {
    const intl = useIntl();
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>{title}</DialogTitle>
            <DialogContent
                css={css`
                    white-space: pre-wrap;
                    overflow-wrap: anywhere;
                `}
            >
                {findLinks(text).map((piece, index) =>
                    piece.url ? (
                        <ExternalLink key={index} url={piece.url}>
                            {piece.text}
                        </ExternalLink>
                    ) : (
                        piece.text
                    )
                )}
            </DialogContent>
            <DialogActions>
                <Button
                    onClick={onClose}
                    css={css`
                        color: ${Color.bloomRed};
                    `}
                >
                    {intl.formatMessage({ id: "ok" })}
                </Button>
            </DialogActions>
        </Dialog>
    );
};
