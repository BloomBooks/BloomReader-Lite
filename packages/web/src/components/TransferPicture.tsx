/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { ReactNode } from "react";

/**
 * A row of large Material icons that stands for one of the existing Bloom Reader's pictures of books moving between
 * devices, such as a laptop, a book, an arrow and a phone. `label` is what a screen reader says for it. A caller adds
 * its own spacing through the css prop.
 */
export function TransferPicture(props: { label: string; children: ReactNode; className?: string }) {
    return (
        <div
            role="img"
            aria-label={props.label}
            className={props.className}
            css={css`
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 8px;
                color: ${Color.primaryDark};
                svg {
                    font-size: 48px;
                }
            `}
        >
            {props.children}
        </div>
    );
}
