import type { LostBooks } from "bloom-reader-shared/bridge/contract";
import { useState } from "react";
import { useIntl } from "react-intl";
import { backend } from "../api/backend";
import { warn } from "../api/warn";
import { FolderAlert } from "./FolderAlert";

/**
 * Searches for lost books, as the existing Bloom Reader does, and hands each search's result to `onSearched`:
 * - `pick(why)` shows the alert "Select Bloom directory", which gives the reason `why`; closing it in any way
 *   opens the folder picker, whose folder is then searched.
 * - `request(why)` gets the app access to the `Bloom` folder, as the existing Bloom Reader's GetFromBloomFolder
 *   does, and searches it: the backend asks for the storage permission on Android 10 and earlier, and when it still may
 *   not read the folder, the request goes on as `pick`.
 *
 * `alert` is the alert to render.
 */
export function useBloomFolderRequest(onSearched: (result: LostBooks) => void) {
    const intl = useIntl();
    const [message, setMessage] = useState<string>();
    const pick = (why: string) => setMessage(why);
    const search = (pickFolder: boolean, why: string) =>
        backend()
            .methods.importLostBooks({ pickFolder })
            .then((result) => (result.outcome === "needsFolder" ? pick(why) : onSearched(result)))
            .catch(warn("Could not search the Bloom folder."));
    const request = (why: string) => search(false, why);
    const alert = message === undefined ? null : (
        <FolderAlert
            title={intl.formatMessage({ id: "select_bloom_directory" })}
            message={message}
            onOk={() => {
                setMessage(undefined);
                search(true, message);
            }}
        />
    );
    return { pick, request, alert };
}
