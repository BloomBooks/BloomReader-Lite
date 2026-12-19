/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import ShelvesIcon from "@mui/icons-material/Shelves";
import { shelfCssColor } from "bloom-reader-shared/dist/books/shelfColor";
import { Shelf, displayName } from "bloom-reader-shared/dist/models/BookOrShelf";
import { deviceLanguage } from "../../l10n/deviceLanguage";
import { rowStyles } from "./rowStyles";

/**
 * A shelf's row in the list, laid out as a book's row: the bookshelf icon, in black on the shelf's colour, in place of
 * the thumbnail, and no speaker icon, as in the existing Bloom Reader.
 */
export function ShelfListItem(props: {
    shelf: Shelf;
    isSelected: boolean;
    isHighlighted?: boolean;
}) {
    return (
        <div
            css={css`
                ${rowStyles.container};
                ${props.isHighlighted ? rowStyles.containerHighlighted : ""}
                ${props.isSelected ? rowStyles.containerSelected : ""}
            `}
        >
            <ShelvesIcon
                data-testid="shelf-icon"
                css={css`
                    ${rowStyles.thumbnail};
                    color: black;
                `}
                style={{ backgroundColor: shelfCssColor(props.shelf.color) }}
            />
            <div css={rowStyles.titleContainer}>
                <span css={rowStyles.title}>
                    {displayName(props.shelf, deviceLanguage())}
                </span>
            </div>
        </div>
    );
}
