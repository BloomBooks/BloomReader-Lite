/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import LocalFloristOutlinedIcon from "@mui/icons-material/LocalFloristOutlined";
import VolumeUpIcon from "@mui/icons-material/VolumeUp";
import {
    Book,
    BookFeatures,
    displayName,
} from "bloom-reader-shared/dist/models/BookOrShelf";
import { FunctionComponent, useEffect, useState } from "react";
import { useIntl } from "react-intl";
import { describeError } from "bloom-reader-shared/dist/bridge/envelope";
import { backend } from "../../api/backend";
import { rowStyles as styles } from "./rowStyles";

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

export default BookListItem;
