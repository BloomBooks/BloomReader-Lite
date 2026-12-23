import type { LostBooks } from "bloom-reader-shared/bridge/contract";
import { useMountEffect } from "bloom-reader-shared/util/useMountEffect";
import { FunctionComponent } from "react";
import { useIntl } from "react-intl";
import { useBloomFolderRequest } from "../useBloomFolderRequest";

/**
 * The request for the `Bloom` folder that the book list makes once, as it starts, if the folder is `needed` then, so
 * that the backend can read `deviceId.json`, as the existing Bloom Reader asks at each start (see
 * useBloomFolderRequest). The books in the folder are added, as "Find lost books" adds them.
 */
export const StartFolderRequest: FunctionComponent<{
    needed: boolean;
    onLostBooks: (result: LostBooks) => void;
}> = ({ needed, onLostBooks }) => {
    const intl = useIntl();
    const { request, alert } = useBloomFolderRequest(onLostBooks);
    // An effect, because the request comes from the app's start and not from anything that the user does.
    useMountEffect(() => {
        if (needed) request(intl.formatMessage({ id: "request_bloom_permission_device_stats" }));
    });
    return alert;
};
