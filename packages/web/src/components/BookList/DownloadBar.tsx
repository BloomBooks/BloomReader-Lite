/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import Button from "@mui/material/Button";
import LinearProgress from "@mui/material/LinearProgress";
import {
    Downloads,
    noDownloads,
} from "bloom-reader-shared/dist/bridge/contract";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { DOWNLOAD_BAR_HEIGHT } from "bloom-reader-shared/dist/constants/Size";
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import { FunctionComponent, useState } from "react";
import { FormattedMessage } from "react-intl";
import { backend } from "../../api/backend";

/**
 * The bar at the bottom of the screen while books download from Bloom Library, as in the existing Bloom Reader: what
 * is downloading, how far it has got, and Cancel, which stops every download. It shows nothing when none runs. It
 * goes at the end of the book list, where it also leaves room for itself, so that it does not cover the last book.
 */
export const DownloadBar: FunctionComponent = () => {
    const [{ titles, progress }, setDownloads] =
        useState<Downloads>(noDownloads);

    // An effect, because the downloads run in the backend, outside React. The bar asks for them when it appears,
    // because the book list loads again after a book is read, perhaps while a download runs. An event that comes
    // before the answer is newer than it, so the answer is then dropped.
    useMountEffect(() => {
        const client = backend();
        let heardEvent = false;
        client.methods
            .getDownloads()
            .then((downloads) => {
                if (!heardEvent) setDownloads(downloads);
            })
            .catch((e) => console.warn("Could not get the downloads.", e));
        const show = ({ downloads }: { downloads: Downloads }) => {
            heardEvent = true;
            setDownloads(downloads);
        };
        const unsubscribe = [
            client.on("downloadProgress", show),
            client.on("downloadDone", show),
            client.on("downloadFailed", show),
            client.on("downloadCancelled", show),
        ];
        return () => unsubscribe.forEach((stop) => stop());
    });

    if (titles.length === 0) return null;
    return (
        <>
            <div css={styles.room} />
            <div css={styles.bar} role="status">
            <div css={styles.message}>
                {titles.length === 1 ? (
                    <FormattedMessage
                        id="downloading_file"
                        values={{ 1: titles[0] }}
                    />
                ) : (
                    <FormattedMessage id="downloading_books" />
                )}
            </div>
            <div css={styles.bottomRow}>
                <LinearProgress
                    variant="determinate"
                    // Whole percents, as the existing Bloom Reader shows.
                    value={Math.floor(progress * 100)}
                    css={styles.progress}
                />
                <Button
                    css={styles.cancel}
                    onClick={() =>
                        backend()
                            .methods.cancelDownloads()
                            .catch((e) =>
                                console.warn("Could not cancel the downloads.", e)
                            )
                    }
                >
                    <FormattedMessage id="cancel" />
                </Button>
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
    cancel: css`
        margin-right: 8px;
        color: ${Color.downloadButtons};
        text-transform: uppercase;
    `,
};
