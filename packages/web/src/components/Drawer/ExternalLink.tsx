import Link from "@mui/material/Link";
import { FunctionComponent, ReactNode } from "react";
import { backend } from "../../api/backend";
import { warn } from "../../api/warn";

/**
 * A link that opens outside the app, in the device's browser or email app, as links in the existing Bloom Reader's
 * drawer and About dialogs do. Followed in the page, a web address would open Bloom Library's screen instead.
 */
export const ExternalLink: FunctionComponent<{
    url: string;
    onOpened?: () => void;
    children: ReactNode;
}> = ({ url, onOpened, children }) => (
    <Link
        href={url}
        onClick={(e) => {
            e.preventDefault();
            backend()
                .methods.openExternally({ url })
                .catch(warn(`Could not open ${url}.`));
            onOpened?.();
        }}
    >
        {children}
    </Link>
);
