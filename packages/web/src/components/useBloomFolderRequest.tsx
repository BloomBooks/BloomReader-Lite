import type { LostBooks } from "bloom-reader-shared/dist/bridge/contract";
import { useState } from "react";
import { useIntl } from "react-intl";
import { backend } from "../api/backend";
import { warn } from "../api/warn";
import { FolderAlert } from "./FolderAlert";

/**
 * Gets the app access to the `Bloom` folder and adds the books in it, as the existing Bloom Reader's GetFromBloomFolder
 * does: on Android 10 and earlier the backend first asks for the storage permission, and once it is granted the folder
 * is searched at once; otherwise, or when the user refuses, the alert "Select Bloom directory" says why, with `message`,
 * and closing it in any way opens the folder picker, whose folder is then searched. `request` starts it, and `alert`
 * is the alert to render.
 */
export function useBloomFolderRequest(onSearched: (result: LostBooks) => void) {
    const intl = useIntl();
    const [message, setMessage] = useState<string>();
    const search = (pickFolder: boolean) =>
        backend()
            .methods.importLostBooks({ pickFolder })
            .then(onSearched)
            .catch(warn("Could not search the Bloom folder."));
    const request = (alertMessage: string) =>
        backend()
            .methods.requestOldBloomFolderPermission()
            .then(({ granted }) => (granted ? search(false) : setMessage(alertMessage)))
            .catch(warn("Could not ask for the Bloom folder."));
    const alert = message !== undefined && (
        <FolderAlert
            title={intl.formatMessage({ id: "select_bloom_directory" })}
            message={message}
            onOk={() => {
                setMessage(undefined);
                search(true);
            }}
        />
    );
    return { request, alert };
}
