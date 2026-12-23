import type { LostBooks } from "bloom-reader-shared/bridge/contract";
import { useState } from "react";
import { useIntl } from "react-intl";
import { backend } from "../api/backend";
import { warn } from "../api/warn";
import { FolderAlert } from "./FolderAlert";

/**
 * Searches for lost books, as the existing Bloom Reader does, and hands each search's result to `onSearched`:
 * - `pick(message)` shows the alert "Select Bloom directory", which says why with `message`; closing it in any way
 *   opens the folder picker, whose folder is then searched.
 * - `request(message)` gets the app access to the `Bloom` folder, as the existing Bloom Reader's GetFromBloomFolder
 *   does, and searches it: the backend asks for the storage permission on Android 10 and earlier, and when it still may
 *   not read the folder, the request goes on as `pick`.
 *
 * `alert` is the alert to render.
 */
export function useBloomFolderRequest(onSearched: (result: LostBooks) => void) {
    const intl = useIntl();
    const [message, setMessage] = useState<string>();
    const search = (pickFolder: boolean, onNeedsFolder?: () => void) =>
        backend()
            .methods.importLostBooks({ pickFolder })
            .then((result) => (result.outcome === "needsFolder" ? onNeedsFolder?.() : onSearched(result)))
            .catch(warn("Could not search the Bloom folder."));
    const pick = (alertMessage: string) => setMessage(alertMessage);
    const request = (alertMessage: string) => search(false, () => pick(alertMessage));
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
    return { pick, request, alert };
}
