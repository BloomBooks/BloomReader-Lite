import type { LostBooks } from "bloom-reader-shared/dist/bridge/contract";
import { useState } from "react";
import { useIntl } from "react-intl";
import { backend } from "../api/backend";
import { warn } from "../api/warn";
import { FolderAlert } from "./FolderAlert";

/**
 * Searches for lost books, as the existing Bloom Reader does, and hands each search's result to `onSearched`:
 * - `search(pickFolder)` searches the Bloom folder, or with `pickFolder` the folder that the user picks.
 * - `pick(message)` shows the alert "Select Bloom directory", which says why with `message`; closing it in any way
 *   opens the folder picker, whose folder is then searched.
 * - `request(message)` gets the app access to the `Bloom` folder, as the existing Bloom Reader's GetFromBloomFolder
 *   does: on Android 10 and earlier the backend first asks for the storage permission, and once it is granted the
 *   folder is searched at once; otherwise, or when the user refuses, it goes on as `pick`.
 *
 * `alert` is the alert to render.
 */
export function useBloomFolderRequest(onSearched: (result: LostBooks) => void) {
    const intl = useIntl();
    const [message, setMessage] = useState<string>();
    const search = (pickFolder: boolean) =>
        backend()
            .methods.importLostBooks({ pickFolder })
            .then(onSearched)
            .catch(warn("Could not search the Bloom folder."));
    const pick = (alertMessage: string) => setMessage(alertMessage);
    const request = (alertMessage: string) =>
        backend()
            .methods.requestOldBloomFolderPermission()
            .then(({ granted }) => (granted ? search(false) : pick(alertMessage)))
            .catch(warn("Could not ask for the Bloom folder."));
    const alert = message === undefined ? null : (
        <FolderAlert
            title={intl.formatMessage({ id: "select_bloom_directory" })}
            message={message}
            onOk={() => {
                setMessage(undefined);
                search(true);
            }}
        />
    );
    return { search, pick, request, alert };
}
