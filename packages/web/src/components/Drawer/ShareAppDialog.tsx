/** @jsxImportSource @emotion/react **/
import { warn } from "../../api/warn";
import { css } from "@emotion/react";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import PhoneAndroidIcon from "@mui/icons-material/PhoneAndroid";
import Button from "@mui/material/Button";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { showMessage } from "../../api/userMessages";
import { DialogColumn } from "../DialogColumn";
import { TransferPicture } from "../TransferPicture";

/**
 * The dialog that the drawer's "Share Bloom Reader app" opens, as the existing Bloom Reader's ShareDialogFragment: a
 * picture, "Share this Bloom Reader app with a friend!", Share, which sends the app's own APK, "or", a link that sends
 * the address of the app's store page, and Cancel. Share and the link close the dialog. Touching outside it closes it.
 * @param storeUrl The app's store page, from the backend (see the contract's `getAppVersion`). Without one, the dialog
 * has no "or" and no link.
 */
export function ShareAppDialog(props: { storeUrl?: string; onClose: () => void }) {
    const intl = useIntl();
    const appName = intl.formatMessage({ id: "app_name" });

    const shareApk = () => {
        props.onClose();
        backend()
            .methods.shareApp({ dialogTitle: intl.formatMessage({ id: "share_app_via" }) })
            .catch((e) => {
                console.warn("Could not share the app.", e);
                showMessage(intl.formatMessage({ id: "failed_to_share_apk" }));
            });
    };
    const shareLink = () => {
        props.onClose();
        // The existing Bloom Reader's text, spaces and blank lines and all.
        const recommendation = intl.formatMessage({ id: "recommend_app" }, { 1: appName });
        backend()
            .methods.shareText({
                text: `\n${recommendation}\n\n${props.storeUrl} \n\n`,
                subject: appName,
                dialogTitle: intl.formatMessage({ id: "share_link_via" }),
            })
            .catch(warn("Could not share the link."));
    };

    const textCss = css`
        color: ${Color.primary};
        padding: 12px;
        text-align: center;
    `;
    return (
        <DialogColumn onClose={props.onClose} closeLabel={intl.formatMessage({ id: "cancel" })}>
            <TransferPicture
                label={intl.formatMessage({ id: "app.share.appPicture" })}
                css={css`
                    padding: 10px 40px 20px;
                `}
            >
                <PhoneAndroidIcon />
                <ArrowForwardIcon />
                <PhoneAndroidIcon />
            </TransferPicture>
            <div
                css={css`
                    ${textCss};
                    margin: 0 30px 50px;
                `}
            >
                {intl.formatMessage({ id: "share_app_with_friend" })}
            </div>
            <Button
                onClick={shareApk}
                css={css`
                    margin-bottom: 70px;
                    padding: 12px;
                    border-radius: 5px;
                    background-color: ${Color.bloomRed};
                    color: white;
                    text-transform: none;
                    &:hover {
                        background-color: ${Color.bloomRed};
                    }
                `}
            >
                {intl.formatMessage({ id: "share" })}
            </Button>
            {props.storeUrl && (
                <>
                    <div
                        css={css`
                            color: ${Color.primary};
                        `}
                    >
                        {intl.formatMessage({ id: "or" })}
                    </div>
                    <Button
                        onClick={shareLink}
                        css={css`
                            margin-bottom: 50px;
                            padding: 12px;
                            color: ${Color.bloomRed};
                            text-decoration: underline;
                            text-transform: none;
                        `}
                    >
                        {intl.formatMessage({ id: "share_app_link" })}
                    </Button>
                </>
            )}
        </DialogColumn>
    );
}
