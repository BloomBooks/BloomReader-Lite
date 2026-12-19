/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import PhoneAndroidIcon from "@mui/icons-material/PhoneAndroid";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { useIntl } from "react-intl";
import { backend } from "../../api/backend";

/**
 * The store page that "Share the link" sends. The existing Bloom Reader sends the page of its production app in every
 * flavor, and so does this app.
 */
const STORE_URL = "https://play.google.com/store/apps/details?id=org.sil.bloom.reader";

function showToast(message: string) {
    backend()
        .methods.showToast({ message })
        .catch((e) => console.warn("Could not show a message.", e));
}

/**
 * The dialog that the drawer's "Share Bloom Reader app" opens, as the existing Bloom Reader's ShareDialogFragment: a
 * picture, "Share this Bloom Reader app with a friend!", Share, which sends the app's own APK, "or", a link that sends
 * the address of the app's store page, and Cancel. Share and the link close the dialog. Touching outside it closes it.
 */
export function ShareAppDialog(props: { onClose: () => void }) {
    const intl = useIntl();
    const appName = intl.formatMessage({ id: "app_name" });

    const shareApk = () => {
        props.onClose();
        backend()
            .methods.shareApp({ dialogTitle: intl.formatMessage({ id: "share_app_via" }) })
            .catch((e) => {
                console.warn("Could not share the app.", e);
                showToast(intl.formatMessage({ id: "failed_to_share_apk" }));
            });
    };
    const shareLink = () => {
        props.onClose();
        // The existing Bloom Reader's text, spaces and blank lines and all.
        const recommendation = intl.formatMessage({ id: "recommend_app" }, { 1: appName });
        backend()
            .methods.shareText({
                text: `\n${recommendation}\n\n${STORE_URL} \n\n`,
                subject: appName,
                dialogTitle: intl.formatMessage({ id: "share_link_via" }),
            })
            .catch((e) => console.warn("Could not share the link.", e));
    };

    const textCss = css`
        color: ${Color.primary};
        padding: 12px;
        text-align: center;
    `;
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
                <div
                    role="img"
                    aria-label={intl.formatMessage({ id: "app.share.appPicture" })}
                    css={css`
                        display: flex;
                        align-items: center;
                        gap: 8px;
                        padding: 10px 40px 20px;
                        color: ${Color.primaryDark};
                        svg {
                            font-size: 48px;
                        }
                    `}
                >
                    <PhoneAndroidIcon />
                    <ArrowForwardIcon />
                    <PhoneAndroidIcon />
                </div>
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
                <Button
                    onClick={props.onClose}
                    css={css`
                        align-self: flex-end;
                        color: ${Color.bloomRed};
                    `}
                >
                    {intl.formatMessage({ id: "cancel" })}
                </Button>
            </div>
        </Dialog>
    );
}
