/** @jsxImportSource @emotion/react **/
import { warn } from "../../api/warn";
import { css } from "@emotion/react";
import Button from "@mui/material/Button";
import LinearProgress from "@mui/material/LinearProgress";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { DOWNLOAD_BAR_HEIGHT } from "bloom-reader-shared/dist/constants/Size";
import { BookOrShelf } from "bloom-reader-shared/dist/models/BookOrShelf";
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import { FunctionComponent, useEffect, useEffectEvent, useReducer } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { SNACKBAR_MS, showMessage } from "../../api/userMessages";
import { DOWNLOAD_FAILED_MS, emptyStrip, Notice, noticeText, stripReducer, stripShown } from "./downloadStrip";

/**
 * The strip at the bottom of the screen for the downloads from Bloom Library, as the existing Bloom Reader's
 * DownloadsView: while books download, what is downloading, how far it has got, and Cancel, which stops every download;
 * then "Book download is complete" with READ NOW, or "Book downloads are complete" with VIEW BOOKS; and the messages of
 * each download that ends. It shows nothing when it has none of these. It goes at the end of the book list, where it
 * also leaves room for itself, so that it does not cover the last book. While it shows, the native host leaves it
 * showing below Bloom Library too.
 * @param onReadNow Shows the book list and opens the book or shelf, for READ NOW.
 * @param onAdded Called for each book or shelf that a download added, which the book list highlights.
 * @param reading Whether a book covers the strip. A download's message then shows over the book in the strip's place,
 * as the existing Bloom Reader's toast shows over its reader.
 */
export const DownloadBar: FunctionComponent<{
    onReadNow: (item: BookOrShelf) => void;
    onAdded: (item: BookOrShelf) => void;
    reading: boolean;
}> = ({ onReadNow, onAdded, reading }) => {
    const intl = useIntl();
    const [state, dispatch] = useReducer(stripReducer, emptyStrip);
    const { downloads, ready, notice } = state;
    const shown = stripShown(state);

    // The downloads that ended, which wait in the backend until the strip takes them, oldest first, and then the
    // downloads as they are.
    const takeDownloads = useEffectEvent(() => {
        backend()
            .methods.takeDownloads()
            .then((changes) =>
                changes.forEach((params) => {
                    dispatch({ type: "downloadsChanged", params });
                    if (params.added) onAdded(params.added);
                })
            )
            .catch(warn("Could not take the downloads that ended."));
    });
    // An effect, because the downloads run in the backend, outside React.
    useMountEffect(() => backend().on("downloadsChanged", (params) => dispatch({ type: "downloadsChanged", params })));
    // An effect, because what ended waits in the backend, outside React. The strip takes it as it starts, because a
    // download may have ended before the strip could hear of it, such as one that ran on while the app was not running,
    // and then each time the backend says that a download ended. Not useMountEffect: an Effect Event may be called only
    // from React's own effects.
    useEffect(() => {
        takeDownloads();
        return backend().on("downloadsEnded", () => takeDownloads());
    }, []);
    // While a book covers the strip, a download's message shows in the snackbar over the book in its place.
    const shownOverBook = useEffectEvent((shown: Notice) => {
        if (reading) showMessage(noticeText(intl, shown));
        return reading;
    });
    // An effect, because a message goes after a time, outside React's rendering.
    useEffect(() => {
        if (!notice) return;
        if (shownOverBook(notice)) return dispatch({ type: "noticeDone", notice });
        const timer = setTimeout(
            () => dispatch({ type: "noticeDone", notice }),
            notice.failed ? DOWNLOAD_FAILED_MS : SNACKBAR_MS
        );
        return () => clearTimeout(timer);
    }, [notice]);
    // An effect, because the native host, outside React, leaves room for the strip below Bloom Library, and the
    // snackbar, which another component draws, goes above it.
    useEffect(() => {
        backend()
            .methods.setDownloadStripShown({ shown })
            .catch(warn("Could not report whether the download strip shows."));
        document.documentElement.style.setProperty(
            "--download-strip-height",
            `${shown ? DOWNLOAD_BAR_HEIGHT : 0}px`
        );
    }, [shown]);

    if (!shown) return null;
    const showBookList = () =>
        backend().methods.showBookList().catch(warn("Could not show the book list."));
    const message = notice
        ? noticeText(intl, notice)
        : downloads.titles.length === 1
          ? intl.formatMessage({ id: "downloading_file" }, { 1: downloads.titles[0] })
          : downloads.titles.length > 1
            ? intl.formatMessage({ id: "downloading_books" })
            : ready?.item
              ? intl.formatMessage({ id: "download_is_complete" })
              : ready
                ? intl.formatMessage({ id: "downloads_are_complete" })
                : "";
    return (
        <>
            <div css={styles.room} />
            <div css={styles.bar} role="status">
                <div css={styles.message}>{message}</div>
                <div css={styles.bottomRow}>
                    {downloads.titles.length > 0 ? (
                        <>
                            <LinearProgress
                                variant="determinate"
                                // Whole percents, as the existing Bloom Reader shows.
                                value={Math.floor(downloads.progress * 100)}
                                css={styles.progress}
                            />
                            <Button
                                css={styles.button}
                                onClick={() => {
                                    dispatch({ type: "cancelled" });
                                    backend()
                                        .methods.cancelDownloads()
                                        .catch(warn("Could not cancel the downloads."));
                                }}
                            >
                                <FormattedMessage id="cancel" />
                            </Button>
                        </>
                    ) : (
                        ready && (
                            <Button
                                css={[styles.button, styles.readyButton]}
                                onClick={() => {
                                    dispatch({ type: "readyDone" });
                                    // As in the existing Bloom Reader, VIEW BOOKS leaves Bloom Library for the book
                                    // list, and READ NOW opens the book. The book shows over the book list, so READ NOW
                                    // leaves Bloom Library too.
                                    showBookList();
                                    if (ready.item) onReadNow(ready.item);
                                }}
                            >
                                <FormattedMessage id={ready.item ? "read_now" : "view_books"} />
                            </Button>
                        )
                    )}
                </div>
            </div>
        </>
    );
};

const styles = {
    room: css`
        height: ${DOWNLOAD_BAR_HEIGHT}px;
    `,
    bar: css`
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        height: ${DOWNLOAD_BAR_HEIGHT}px;
        box-sizing: border-box;
        border-top: 1px solid ${Color.background};
        background-color: ${Color.primaryDark};
        display: flex;
        flex-direction: column;
    `,
    message: css`
        margin: 8px 16px 0 16px;
        font-size: 16px;
        color: white;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    `,
    bottomRow: css`
        flex: 1;
        display: flex;
        align-items: center;
        justify-content: flex-end;
    `,
    progress: css`
        flex: 1;
        margin: 0 16px;
        height: 5px;
        border-radius: 5px;
        background-color: white;
        & .MuiLinearProgress-bar {
            border-radius: 5px;
            background-color: ${Color.downloadButtons};
        }
    `,
    button: css`
        margin-right: 8px;
        color: ${Color.downloadButtons};
        text-transform: uppercase;
    `,
    // The existing Bloom Reader's READ NOW has a 16dp end margin, where Cancel has 8dp.
    readyButton: css`
        margin-right: 16px;
    `,
};
