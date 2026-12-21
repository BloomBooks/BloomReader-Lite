import { css } from "@emotion/react";
import { Color } from "bloom-reader-shared/dist/constants/Color";

// The layout of the existing Bloom Reader's book_list_content.xml, in CSS pixels for its dp.
export const rowStyles = {
    container: css`
        display: flex;
        flex-direction: row;
        margin-top: 16px;
        background-color: white;
    `,
    containerHighlighted: css`
        background-color: ${Color.newBookHighlight};
    `,
    containerSelected: css`
        background-color: ${Color.accent};
    `,
    titleContainer: css`
        display: flex;
        flex-direction: column;
        margin-top: -2px;
        flex: 1;
        min-width: 0;
    `,
    // textAppearanceListItem: 16sp, black at 87%.
    title: css`
        margin-inline-start: 16px;
        font-size: 16px;
        color: rgba(0, 0, 0, 0.87);
        overflow-wrap: anywhere;
    `,
    thumbnail: css`
        flex-shrink: 0;
        box-sizing: border-box;
        width: 64px;
        height: 64px;
        margin-inline-start: 16px;
        padding: 2px;
        object-fit: contain;
        color: ${Color.bloomRed};
    `,
    featureIcons: css`
        display: flex;
        padding-top: 6px;
    `,
    speakerIcon: css`
        height: 10px;
        width: 10px;
        margin-inline-start: 16px;
        color: ${Color.speakerIcon};
    `,
};
