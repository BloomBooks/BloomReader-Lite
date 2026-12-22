import type { LostBooks } from "bloom-reader-shared/dist/bridge/contract";
import { FunctionComponent } from "react";
import { useIntl } from "react-intl";
import { useBloomFolderRequest } from "../useBloomFolderRequest";
import { RedBorderRow } from "./RedBorderRow";

/**
 * The existing Bloom Reader's "Check for Lost Books" row, which it shows like a shelf while the `Bloom` folder exists
 * but the app may not read it. A tap asks for the folder (see useBloomFolderRequest), with the existing Bloom Reader's
 * message for lost books, and adds the books in it.
 */
export const LostBooksRow: FunctionComponent<{ onLostBooks: (result: LostBooks) => void }> = ({ onLostBooks }) => {
    const intl = useIntl();
    const { request, alert } = useBloomFolderRequest(onLostBooks);
    return (
        <>
            <RedBorderRow
                label={intl.formatMessage({ id: "show_books_in_old_bloom_folder" })}
                onClick={() => request(intl.formatMessage({ id: "request_bloom_permission_lost" }))}
            />
            {alert}
        </>
    );
};
