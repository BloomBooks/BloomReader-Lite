/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import {
    Book,
    BookFeatures,
    displayName,
} from "bloom-reader-shared/dist/models/BookOrShelf";
import { FunctionComponent, useEffect, useState } from "react";
import { FormattedMessage } from "react-intl";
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

    return (
        <div
            css={css`
                ${styles.container};
                ${props.isHighlighted ? styles.containerHighlighted : ""}
                ${props.isSelected ? styles.containerSelected : ""}
            `}
        >
            {thumbnailUrl && (
                <img src={thumbnailUrl} css={styles.thumbnail} />
            )}
            <div css={styles.titleContainer}>
                <span css={styles.title}>{displayName(book)}</span>
                {props.book.features.includes(BookFeatures.talkingBook) && (
                    <span>
                        <FormattedMessage id="app.bookList.talkingBook" />
                    </span>
                    // TODO: IMPLEMENT ME
                    // <Icon
                    //     name="md-volume-high"
                    //     color={ThemeColors.speakerIcon}
                    // />
                )}
            </div>
        </div>
    );
};

const styles = {
    container: css`
        display: flex;
        flex-direction: row;
        padding: 8px;
        background-color: white;
    `,
    containerHighlighted: css`
        background-color: ${Color.newBookHighlight};
    `,
    containerSelected: css`
        background-color: ${Color.lightGray};
    `,
    titleContainer: css`
        display: flex;
        flex-direction: column;
        padding-inline-start: 8px;
        flex: 1;
    `,
    title: css`
        font-size: 20px;
        margin-bottom: 4px;
        color: black;
        flex: 1;
        flex-wrap: wrap;
    `,
    thumbnail: css`
        width: 64px;
        height: 64px;
    `,
};

export default BookListItem;
