/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import { FunctionComponent } from "react";

/**
 * The picture under a folder alert's message, of the folder picker's button that the message asks the user to touch: the
 * existing Bloom Reader's ic_use_this_folder, a tilted blue button that says "USE THIS FOLDER", in English as there.
 */
export const UseThisFolderPicture: FunctionComponent = () => (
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
