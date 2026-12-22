import type { LostBooks } from "bloom-reader-shared/dist/bridge/contract";
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import { FunctionComponent, useState } from "react";
import { useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { useBackHandler } from "../../api/useBackHandler";
import { warn } from "../../api/warn";
import { MessageDialog } from "../MessageDialog";
import { UseThisFolderPicture } from "../UseThisFolderPicture";

/**
 * As the existing Bloom Reader asks at each start when `deviceId.json` is in the `Bloom` folder and the app may not read
 * the folder (see the contract's `takeStatsFolderRequest`): the "Select Bloom directory" alert, which opens the folder
 * picker however it is closed. The books that the picked folder holds are added, as "Find lost books" adds them, and the
 * backend then reads the Stats ID from the file.
 */
export const StatsFolderRequest: FunctionComponent<{ onLostBooks: (result: LostBooks) => void }> = ({
    onLostBooks,
}) => {
    const intl = useIntl();
    const [asking, setAsking] = useState(false);
    // An effect, because the backend knows whether the file is there.
    useMountEffect(() => {
        backend()
            .methods.takeStatsFolderRequest()
            .then(({ ask }) => setAsking(ask))
            .catch(warn("Could not look for deviceId.json."));
    });
    const pick = () => {
        setAsking(false);
        backend()
            .methods.importLostBooks({ pickFolder: true })
            .then((result) => {
                onLostBooks(result);
                if (result.outcome === "searched") return backend().methods.getStatsId();
            })
            .catch(warn("Could not read the Bloom folder."));
    };
    useBackHandler(asking, pick);
    return asking ? (
        <MessageDialog
            title={intl.formatMessage({ id: "select_bloom_directory" })}
            message={intl.formatMessage({ id: "request_bloom_permission_device_stats" })}
            onOk={pick}
        >
            <UseThisFolderPicture />
        </MessageDialog>
    ) : null;
};
