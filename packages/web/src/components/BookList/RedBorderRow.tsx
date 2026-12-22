/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { FunctionComponent, ReactNode } from "react";
import { rowStyles } from "./rowStyles";

/**
 * A row of the existing Bloom Reader's that asks for access to a folder, such as "Show Books on SD Card" and "Check for
 * Lost Books" (BookListAdapter, specialBehavior): a red border, a red label, and in place of the thumbnail the icon, if
 * any, or an empty space of the thumbnail's size.
 */
export const RedBorderRow: FunctionComponent<{ label: string; icon?: ReactNode; onClick: () => void }> = ({
    label,
    icon,
    onClick,
}) => (
    <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") onClick();
        }}
        css={css`
            ${rowStyles.container};
            // red_border.xml: 1dp, corners of 7dp; the row is inset 16dp at the sides and 4dp at the top.
            margin: 4px 16px 0;
            border: 1px solid ${Color.bloomRed};
            border-radius: 7px;
            align-items: center;
        `}
    >
        <div
            css={css`
                ${rowStyles.thumbnail};
                margin-inline-start: 0;
                padding: 12px;
                & > svg {
                    display: block;
                    width: 100%;
                    height: 100%;
                }
            `}
        >
            {icon}
        </div>
        <span
            css={css`
                ${rowStyles.title};
                color: ${Color.bloomRed};
            `}
        >
            {label}
        </span>
    </div>
);
