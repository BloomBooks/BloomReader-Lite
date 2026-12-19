/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import { Color } from "bloom-reader-lite-shared/dist/constants/Color";
import {
    Book,
    BookFeatures,
    displayName,
} from "bloom-reader-lite-shared/dist/models/BookOrShelf";
import { FunctionComponent, useEffect, useState } from "react";
import { describeError } from "bloom-reader-lite-shared/dist/bridge/envelope";
import { backend } from "../../api/backend";

export interface IProps {
    book: Book;
    isSelected: boolean;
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
                ${props.isSelected ? styles.containerSelected : ""}
            `}
        >
            {thumbnailUrl && (
                <img src={thumbnailUrl} css={styles.thumbnail} />
            )}
            <div css={styles.titleContainer}>
                <span css={styles.title}>{displayName(book)}</span>
                {props.book.features.includes(BookFeatures.talkingBook) && (
                    <span>Talking Book</span>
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
    containerSelected: css`
        background-color: ${Color.lightGray};
    `,
    titleContainer: css`
        display: flex;
        flex-direction: column;
        padding-left: 8px;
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
