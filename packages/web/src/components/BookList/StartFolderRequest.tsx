import type { LostBooks, MethodResult } from "bloom-reader-shared/dist/bridge/contract";
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import { FunctionComponent, useState } from "react";
import { useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { warn } from "../../api/warn";
import { FolderAlert } from "../FolderAlert";

type Request = MethodResult<"takeStartFolderRequest">["request"];

/**
 * The request for the `Bloom` folder that the book list shows as it starts, if the backend says to show one (see the
 * contract's `takeStartFolderRequest`): on the first run, the offer to add the folder's books, which has Cancel; or the
 * existing Bloom Reader's "Select Bloom directory", so that the backend can read `deviceId.json`, which opens the
 * folder picker however it is closed. The books in the folder that the user picks are added, as "Find lost books" adds
 * them. Once the first-run offer is done, the book list asks again, so that the request for `deviceId.json` follows
 * when the offer left the folder unread; the two never show together, and the folder picker opens once.
 */
export const StartFolderRequest: FunctionComponent<{ onLostBooks: (result: LostBooks) => void }> = ({
    onLostBooks,
}) => {
    const intl = useIntl();
    const [request, setRequest] = useState<Request>("none");
    const ask = () => {
        backend()
            .methods.takeStartFolderRequest()
            .then((result) => setRequest(result.request))
            .catch(warn("Could not check for the Bloom folder."));
    };
    // An effect, because the backend knows whether the app has run before and what the Bloom folder holds.
    useMountEffect(ask);
    const search = (then?: () => void) => {
        setRequest("none");
        backend()
            .methods.importLostBooks({ pickFolder: true })
            .then(onLostBooks)
            .catch(warn("Could not search the Bloom folder."))
            .finally(then);
    };

    if (request === "lostBooks")
        return (
            // The existing Bloom Reader's "Check for Lost Books" entry, which asks for the Bloom folder with this text
            // when it is tapped.
            <FolderAlert
                title={intl.formatMessage({ id: "show_books_in_old_bloom_folder" })}
                message={intl.formatMessage({ id: "request_bloom_permission_lost" })}
                onOk={() => search(ask)}
                onCancel={() => {
                    setRequest("none");
                    ask();
                }}
            />
        );
    if (request === "statsId")
        return (
            <FolderAlert
                title={intl.formatMessage({ id: "select_bloom_directory" })}
                message={intl.formatMessage({ id: "request_bloom_permission_device_stats" })}
                onOk={() => search()}
            />
        );
    return null;
};
