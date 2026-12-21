/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { ReactNode } from "react";

/** The red button at the end of the last line of a dialog, as in the existing Bloom Reader's sharing and WiFi dialogs. */
export function DialogEndButton(props: { onClick: () => void; children: ReactNode }) {
    return (
        <Button
            onClick={props.onClick}
            css={css`
                align-self: flex-end;
                color: ${Color.bloomRed};
            `}
        >
            {props.children}
        </Button>
    );
}

/**
 * A dialog whose content is a centred column that ends with a red button (`closeLabel`), as the existing Bloom Reader's
 * sharing dialogs. The button, a touch outside the dialog and Back all call `onClose`.
 */
export function DialogColumn(props: { onClose: () => void; closeLabel: string; children: ReactNode }) {
    return (
        <Dialog open onClose={props.onClose}>
            <div
                css={css`
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    padding: 4px;
                `}
            >
                {props.children}
                <DialogEndButton onClick={props.onClose}>{props.closeLabel}</DialogEndButton>
            </div>
        </Dialog>
    );
}
