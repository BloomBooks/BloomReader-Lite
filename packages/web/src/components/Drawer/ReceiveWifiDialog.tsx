/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import LaptopIcon from "@mui/icons-material/Laptop";
import MenuBookIcon from "@mui/icons-material/MenuBook";
import PhoneAndroidIcon from "@mui/icons-material/PhoneAndroid";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import type { WifiProgress } from "bloom-reader-shared/dist/bridge/contract";
import type { BookOrShelf } from "bloom-reader-shared/dist/models/BookOrShelf";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import { FunctionComponent, useEffect, useRef, useState } from "react";
import { useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { playArrivalSound } from "../arrivalSound";
import { wifiProgressText } from "./wifiProgressText";

/**
 * The screen that the drawer's "Receive books via WiFi" opens, as the existing Bloom Reader's GetFromWiFiActivity: a
 * dialog with a heading, a picture, the progress text, which scrolls to its end as lines arrive, and OK. While it is
 * open the backend listens for books from Bloom Editor and adds each one that arrives to the collection.
 */
export const ReceiveWifiDialog: FunctionComponent<{
    /** A book arrived and is in the collection. The screen uses the function that it is given when it opens. */
    onBookReceived: (item: BookOrShelf) => void;
    onClose: () => void;
}> = ({ onBookReceived, onClose }) => {
    const intl = useIntl();
    const [steps, setSteps] = useState<WifiProgress[]>([]);

    // An effect, because the backend receives the books, outside React, from when the screen opens until it closes.
    useMountEffect(() => {
        const client = backend();
        const unsubscribe = client.on("wifiProgress", (progress) => {
            setSteps((previous) => [...previous, progress]);
            // As in the existing Bloom Reader, the sound plays as each transfer ends, whether or not it worked.
            if (progress.step === "done" || progress.step === "failed") playArrivalSound();
            if (progress.step === "done") onBookReceived(progress.item);
        });
        client.methods
            .startWifiReceive()
            .catch((e) => console.warn("Could not start receiving books over WiFi.", e));
        return () => {
            unsubscribe();
            client.methods
                .stopWifiReceive()
                .catch((e) => console.warn("Could not stop receiving books over WiFi.", e));
        };
    });

    // An effect, because it scrolls an element, outside React: the newest line shows, as in the existing Bloom Reader.
    const progressRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const element = progressRef.current;
        if (element) element.scrollTop = element.scrollHeight;
    }, [steps]);

    return (
        <Dialog
            open
            onClose={onClose}
            maxWidth={false}
            // The existing Bloom Reader's WiFiDialogTheme, in portrait: 95% of the width and 90% of the height.
            slotProps={{
                paper: {
                    sx: {
                        width: "95%",
                        height: "90%",
                        margin: 0,
                        maxHeight: "none",
                        borderRadius: 0,
                    },
                },
            }}
        >
            <div
                css={css`
                    display: flex;
                    flex-direction: column;
                    height: 100%;
                    color: black;
                `}
            >
                <h2
                    css={css`
                        margin: 20px 0 0 0;
                        font-size: 16px;
                        font-weight: bold;
                        text-align: center;
                    `}
                >
                    {intl.formatMessage({ id: "get_books_local_wifi" })}
                </h2>
                <div
                    role="img"
                    aria-label={intl.formatMessage({ id: "app.wifi.picture" })}
                    css={css`
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        gap: 8px;
                        height: 80px;
                        margin: 0 40px;
                        color: ${Color.primaryDark};
                        svg {
                            font-size: 48px;
                        }
                    `}
                >
                    <LaptopIcon />
                    <MenuBookIcon />
                    <ArrowForwardIcon />
                    <PhoneAndroidIcon />
                </div>
                <div
                    ref={progressRef}
                    data-testid="wifi-progress"
                    css={css`
                        flex: 1;
                        overflow-y: auto;
                        padding: 0 30px;
                        white-space: pre-wrap;
                        overflow-wrap: anywhere;
                    `}
                >
                    {steps.map((step) => wifiProgressText(intl, step)).join("")}
                </div>
                <Button
                    onClick={onClose}
                    css={css`
                        align-self: flex-end;
                        color: ${Color.bloomRed};
                    `}
                >
                    {intl.formatMessage({ id: "ok" })}
                </Button>
            </div>
        </Dialog>
    );
};
