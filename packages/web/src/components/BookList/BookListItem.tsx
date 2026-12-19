/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import LocalFloristOutlinedIcon from "@mui/icons-material/LocalFloristOutlined";
import VolumeUpIcon from "@mui/icons-material/VolumeUp";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import {
    Book,
    BookFeatures,
    displayName,
} from "bloom-reader-shared/dist/models/BookOrShelf";
import { FunctionComponent, useEffect, useState } from "react";
import { useIntl } from "react-intl";
import { describeError } from "bloom-reader-shared/dist/bridge/envelope";
import { backend } from "../../api/backend";

export interface IProps {
    book: Book;
    isSelected: boolean;
    /** The book that arrived last, which keeps this colour until another arrives. */
    isHighlighted?: boolean;
}

// export default class BookListItem extends React.PureComponent<IProps, IState> {
export const BookListItem: FunctionComponent<IProps> = (props) => {
    const [thumbnailUrl, setThumbnailUrl] = useState<string | undefined>();
    const { id: bookId, hasThumbnail, modifiedAt } = props.book;

    useEffect(() => {
        async function loadThumbnailAsync() {
            if (!hasThumbnail) {
                return;
            }

            try {
                const { url } = await backend().methods.getThumbnail({
                    bookId,
                });
                setThumbnailUrl(url);
            } catch (e) {
                // TODO: I guess you could set it to a placeholder error image
                console.warn(
                    `The thumbnail of book "${bookId}" was not found. Reason: ${describeError(e)}`
                );
            }
        }

        loadThumbnailAsync();
        // modifiedAt, because a book that was downloaded again may have a new thumbnail under the same id.
    }, [bookId, hasThumbnail, modifiedAt]);

    const book = props.book;
    const isTalkingBook = book.features.includes(BookFeatures.talkingBook);
    const intl = useIntl();

    return (
        <div
            css={css`
                ${styles.container};
                ${props.isHighlighted ? styles.containerHighlighted : ""}
                ${props.isSelected ? styles.containerSelected : ""}
            `}
        >
            {/* Until the thumbnail comes, and for a book without one, the Bloom icon, as in the existing Bloom Reader. */}
            {thumbnailUrl ? (
                <img src={thumbnailUrl} css={styles.thumbnail} />
            ) : (
                <LocalFloristOutlinedIcon
                    data-testid="no-thumbnail-icon"
                    css={styles.thumbnail}
                />
            )}
            <div css={styles.titleContainer}>
                <span css={styles.title}>{displayName(book)}</span>
                <div css={styles.featureIcons}>
                    {/* It keeps its place when hidden, so that every row has the same height, as in the existing
                        Bloom Reader. */}
                    <VolumeUpIcon
                        data-testid="speaker-icon"
                        aria-label={intl.formatMessage({
                            id: "app.bookList.talkingBook",
                        })}
                        aria-hidden={!isTalkingBook}
                        css={styles.speakerIcon}
                        style={{
                            visibility: isTalkingBook ? "visible" : "hidden",
                        }}
                    />
                </div>
            </div>
        </div>
    );
};

// The layout of the existing Bloom Reader's book_list_content.xml, in CSS pixels for its dp.
const styles = {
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

export default BookListItem;
