import { shareSelection } from "bloom-reader-shared/dist/books/sharing";
import type { BookCollection } from "bloom-reader-shared/dist/models/BookCollection";
import type { BookOrShelf } from "bloom-reader-shared/dist/models/BookOrShelf";
import { useRef, useState } from "react";
import { useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { showMessage } from "../../api/userMessages";
import { useBackHandler } from "../../api/useBackHandler";
import { warn } from "../../api/warn";

/** Stops the bundle that the backend is writing to share, if any. */
function stopBundle() {
    backend().methods.cancelShareBundle().catch(warn("Could not cancel sharing."));
}

/**
 * Shares selected books and shelves, as the existing Bloom Reader does: one book as its file, and anything else as a
 * bundle, with a dialog (`sharingBundle`) while it is written, whose Cancel, or Android's Back button, stops it.
 */
export function useShareSelection(bookCollection: BookCollection) {
    const intl = useIntl();
    // Whether a bundle is being written to share, while the dialog with Cancel shows.
    const [sharingBundle, setSharingBundle] = useState(false);
    // The request for that bundle: a new object for each, so that one that ends after Cancel neither closes the dialog
    // of a later one nor stops its bundle. A ref, because only the request's own callbacks read it.
    const bundleRequest = useRef<object | undefined>(undefined);
    const setBundleRequest = (request: object | undefined) => {
        bundleRequest.current = request;
        setSharingBundle(request !== undefined);
    };

    const share = (items: BookOrShelf[]) => {
        const toShare = shareSelection(items, bookCollection);
        if (toShare.kind === "book") {
            backend()
                .methods.shareBook({
                    bookId: toShare.book.id,
                    dialogTitle: intl.formatMessage({ id: "shareBook" }, { 1: toShare.book.title }),
                })
                .catch(warn("Could not share the book."));
            return;
        }
        const request = {};
        setBundleRequest(request);
        backend()
            .methods.shareBundle({
                bookIds: toShare.bookIds,
                shelfIds: toShare.shelfIds,
                dialogTitle: intl.formatMessage({ id: "share_books_via" }),
            })
            .catch((e) => {
                console.warn("Could not share the books.", e);
                if (bundleRequest.current !== request) return;
                showMessage(intl.formatMessage({ id: "failed_to_share_books" }));
                // A request that timed out leaves the backend writing, so it is stopped, lest the share sheet show later.
                stopBundle();
            })
            .finally(() => {
                if (bundleRequest.current === request) setBundleRequest(undefined);
            });
    };
    const cancelSharing = () => {
        setBundleRequest(undefined);
        stopBundle();
    };
    useBackHandler(sharingBundle, cancelSharing);

    return { sharingBundle, share, cancelSharing };
}
