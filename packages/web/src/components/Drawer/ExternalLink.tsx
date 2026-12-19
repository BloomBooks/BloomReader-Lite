/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { FunctionComponent, ReactNode } from "react";
import { backend } from "../../api/backend";

/**
 * A link that opens outside the app, in the device's browser or email app, as links in the existing Bloom Reader's
 * drawer and About dialogs do. Followed in the page, a web address would open Bloom Library's screen instead.
 */
export const ExternalLink: FunctionComponent<{
    url: string;
    children: ReactNode;
}> = ({ url, children }) => (
    <a
        href={url}
        css={css`
            color: ${Color.bloomRed};
        `}
        onClick={(e) => {
            e.preventDefault();
            backend()
                .methods.openExternally({ url })
                .catch((error) => console.warn(`Could not open ${url}.`, error));
        }}
    >
        {children}
    </a>
);
