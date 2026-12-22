import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import { useCallback, useState } from "react";
import { backend } from "../../api/backend";
import { warn } from "../../api/warn";

/**
 * Whether the `Bloom` folder exists but the app may not read it, as the existing Bloom Reader's
 * oldBloomDirectoryExistsButNoAccess decides whether to show "Check for Lost Books", and the function that looks again.
 * It looks as the book list appears and each time the app comes back to the front, where the user may have changed the
 * app's permissions; the book list looks again after each search for lost books, which may have granted the folder.
 */
export function useOldBloomFolderUnreadable(): [boolean, () => void] {
    const [unreadable, setUnreadable] = useState(false);
    const check = useCallback(() => {
        backend()
            .methods.getOldBloomFolder()
            .then(({ exists, hasAccess }) => setUnreadable(exists && !hasAccess))
            .catch(warn("Could not check the Bloom folder."));
    }, []);
    // An effect, because the backend knows the folder and the app's permissions, and the app's state is outside React.
    useMountEffect(() => {
        check();
        return backend().on("appActive", ({ active }) => {
            if (active) check();
        });
    });
    return [unreadable, check];
}
