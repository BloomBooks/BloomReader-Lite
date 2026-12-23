import type { OldBloomFolder } from "bloom-reader-shared/bridge/contract";
import { useMountEffect } from "bloom-reader-shared/util/useMountEffect";
import { useCallback, useState } from "react";
import { backend } from "../../api/backend";
import { warn } from "../../api/warn";

/**
 * What the backend says of the `Bloom` folder (see the contract's `getOldBloomFolder`), undefined until it has
 * answered, and the function that asks again. It asks as the book list appears and each time the app comes back to the
 * front, where the user may have changed the app's permissions; the book list asks again after each search for lost
 * books, which may have granted the folder.
 */
export function useOldBloomFolder(): [OldBloomFolder | undefined, () => void] {
    const [folder, setFolder] = useState<OldBloomFolder>();
    const check = useCallback(() => {
        backend().methods.getOldBloomFolder().then(setFolder).catch(warn("Could not check the Bloom folder."));
    }, []);
    // An effect, because the backend knows the folder and the app's permissions, and the app's state is outside React.
    useMountEffect(() => {
        check();
        return backend().on("appActive", ({ active }) => {
            if (active) check();
        });
    });
    return [folder, check];
}
