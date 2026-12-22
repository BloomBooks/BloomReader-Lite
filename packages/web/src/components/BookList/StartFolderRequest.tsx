import type { LostBooks } from "bloom-reader-shared/dist/bridge/contract";
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import { FunctionComponent } from "react";
import { useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { warn } from "../../api/warn";
import { useBloomFolderRequest } from "../useBloomFolderRequest";

/**
 * The request for the `Bloom` folder that the book list makes as it starts, if the backend says to (see the contract's
 * `getStartFolderRequest`), so that the backend can read `deviceId.json`, as the existing Bloom Reader asks at each
 * start (see useBloomFolderRequest). The books in the folder are added, as "Find lost books" adds them.
 */
export const StartFolderRequest: FunctionComponent<{ onLostBooks: (result: LostBooks) => void }> = ({
    onLostBooks,
}) => {
    const intl = useIntl();
    const { request, alert } = useBloomFolderRequest(onLostBooks);
    // An effect, because the backend knows what the Bloom folder holds and whether the app may read it.
    useMountEffect(() => {
        backend()
            .methods.getStartFolderRequest()
            .then((result) => {
                if (result.request === "statsId")
                    request(intl.formatMessage({ id: "request_bloom_permission_device_stats" }));
            })
            .catch(warn("Could not check for the Bloom folder."));
    });
    return alert || null;
};
