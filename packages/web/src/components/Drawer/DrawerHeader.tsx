/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import { FunctionComponent } from "react";
import { useIntl } from "react-intl";
import { ExternalLink } from "./ExternalLink";

/**
 * The top of the navigation drawer, as in the existing Bloom Reader's nav_header_main.xml. `versionText` is the app's
 * version and build date; it is undefined until the app has said its version. `onLinkOpened` is called when the user
 * opens the link to Bloom Library.
 */
export const DrawerHeader: FunctionComponent<{
    versionText?: string;
    onLinkOpened: () => void;
}> = ({ versionText, onLinkOpened }) => {
    const intl = useIntl();
    return (
        <div
            css={css`
                height: 200px;
                box-sizing: border-box;
                flex-shrink: 0;
                display: flex;
                flex-direction: column;
                justify-content: flex-end;
                padding: 16px;
                @media (min-width: 820px) {
                    padding-left: 64px;
                    padding-right: 64px;
                }
                // side_nav_bar.xml: angle 135, from #4E4E4E to #000000, which runs from the bottom right to the top left.
                background: linear-gradient(315deg, #4e4e4e, #000000, #000000);
                color: #ffffff;
            `}
        >
            <img
                src="./bloom-reader-against-dark.png"
                alt={intl.formatMessage({ id: "app.drawer.bloomReaderLogo" })}
                css={css`
                    width: 100%;
                    height: 80px;
                    padding-top: 16px;
                    box-sizing: border-box;
                    object-fit: contain;
                    object-position: left;
                `}
            />
            <div
                css={css`
                    display: flex;
                    padding-top: 10px;
                `}
            >
                <div
                    css={css`
                        flex: 1;
                        min-width: 0;
                    `}
                >
                    <div
                        css={css`
                            font-size: 14px;
                        `}
                    >
                        {/* The layout's text, which the existing Bloom Reader keeps when it cannot read its version. */}
                        {versionText ?? intl.formatMessage({ id: "app_name" })}
                    </div>
                    <div
                        css={css`
                            font-size: 12px;
                            color: rgba(255, 255, 255, 0.7);
                        `}
                    >
                        {intl.formatMessage(
                            { id: "app.drawer.bloomPlayerVersion" },
                            { version: __BLOOM_PLAYER_VERSION__ }
                        )}
                    </div>
                    <div
                        css={css`
                            font-size: 14px;
                            white-space: nowrap;
                        `}
                    >
                        <ExternalLink url="https://bloomlibrary.org" onOpened={onLinkOpened}>
                            bloomlibrary.org
                        </ExternalLink>
                    </div>
                </div>
                <img
                    src="./sil-logo.svg"
                    alt={intl.formatMessage({ id: "app.drawer.silLogo" })}
                    css={css`
                        width: 56px;
                        // An old WebView makes an SVG without a height 150px high, which pushes the header's top off.
                        height: 34px;
                        align-self: center;
                        object-fit: contain;
                    `}
                />
            </div>
        </div>
    );
};
