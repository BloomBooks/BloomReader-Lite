import SdCardIcon from "@mui/icons-material/SdCard";
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import { FunctionComponent, useState } from "react";
import { useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { warn } from "../../api/warn";
import { FolderAlert } from "../FolderAlert";
import { RedBorderRow } from "./RedBorderRow";

/**
 * The existing Bloom Reader's "Show Books on SD Card" row, with a red SD card icon, at the top of the book list while an
 * SD card has a "BloomExternal" folder that the app may not read (see the contract's `getSdCardOffer`). A tap shows its
 * dialog, and closing the dialog in any way opens the folder picker at that folder. Once the user has chosen it, the
 * row goes and the card's books show in the list.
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
    if (!offer) return null;
    return (
        <>
            <RedBorderRow
                label={intl.formatMessage({ id: "show_books_on_sd_card" })}
                icon={<SdCardIcon />}
                onClick={() => setAsking(true)}
            />
            {asking && (
                <FolderAlert
                    title={intl.formatMessage({ id: "show_books_on_sd_card" })}
                    message={intl.formatMessage({ id: "please_click_use_this_folder" })}
                    onOk={pick}
                />
            )}
        </>
    );
};
