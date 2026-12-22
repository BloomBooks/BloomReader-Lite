/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import SdCardIcon from "@mui/icons-material/SdCard";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import { FunctionComponent, useState } from "react";
import { useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { useBackHandler } from "../../api/useBackHandler";
import { warn } from "../../api/warn";
import { MessageDialog } from "../MessageDialog";
import { rowStyles } from "./rowStyles";

/**
 * The existing Bloom Reader's "Show Books on SD Card" row, at the top of the book list while an SD card has a
 * "BloomExternal" folder that the app may not read (see the contract's `getSdCardOffer`): a red border, a red SD card
 * icon and a red label. A tap shows its dialog, and closing the dialog in any way opens the folder picker at that
 * folder. Once the user has chosen it, the row goes and the card's books show in the list.
 */
export const SdCardRow: FunctionComponent = () => {
    const intl = useIntl();
    const [offer, setOffer] = useState(false);
    const [asking, setAsking] = useState(false);
    // An effect, because the backend knows whether there is a card and whether the app may read it.
    useMountEffect(() => {
        backend()
            .methods.getSdCardOffer()
            .then((result) => setOffer(result.offer))
            .catch(warn("Could not look for an SD card."));
    });
    const pick = () => {
        setAsking(false);
        backend()
            .methods.showBooksOnSdCard()
            .then((result) => setOffer(result.offer))
            .catch(warn("Could not show the books on the SD card."));
    };
    useBackHandler(asking, pick);
    if (!offer) return null;
    return (
        <>
            <div
                role="button"
                onClick={() => setAsking(true)}
                css={css`
                    ${rowStyles.container};
                    // red_border.xml: 1dp, corners of 7dp; the row is inset 16dp at the sides and 4dp at the top.
                    margin: 4px 16px 0;
                    border: 1px solid ${Color.bloomRed};
                    border-radius: 7px;
                    align-items: center;
                `}
            >
                <SdCardIcon
                    css={css`
                        ${rowStyles.thumbnail};
                        margin-inline-start: 0;
                        padding: 12px;
                    `}
                />
                <span
                    css={css`
                        ${rowStyles.title};
                        color: ${Color.bloomRed};
                    `}
                >
                    {intl.formatMessage({ id: "show_books_on_sd_card" })}
                </span>
            </div>
            {asking && (
                <MessageDialog
                    title={intl.formatMessage({ id: "show_books_on_sd_card" })}
                    message={intl.formatMessage({ id: "please_click_use_this_folder" })}
                    onOk={pick}
                >
                    <UseThisFolderButton />
                </MessageDialog>
            )}
        </>
    );
};

/**
 * The picture under the dialog's message, of the folder picker's button that the message asks the user to touch: the
 * existing Bloom Reader's ic_use_this_folder, a tilted blue button that says "USE THIS FOLDER", in English as there.
 */
const UseThisFolderButton: FunctionComponent = () => (
    <div
        aria-hidden
        css={css`
            margin: 24px auto 8px;
            width: fit-content;
            padding: 6px 24px;
            border-radius: 4px;
            background: #367bf5;
            color: white;
            font-weight: 500;
            letter-spacing: 0.05em;
            transform: rotate(-6.4deg);
        `}
    >
        USE THIS FOLDER
    </div>
);
