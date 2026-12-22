import { DownloadProgress, DownloadTask, File } from "expo-file-system";
import { Locations } from "../constants/Locations";
import { ensureFolder, safeUnlink } from "../util/FileUtil";
import { Path } from "../util/Path";

let downloadCount = 0;

/**
 * Removes what a download left when the app stopped in the middle of it. Each download deletes its own file when it
 * ends, so this is run once, when the app starts.
 */
export function emptyDownloadsFolder(): void {
    safeUnlink(Locations.DownloadsFolder);
    ensureFolder(Locations.DownloadsFolder);
}

/**
 * Downloads a book into a file of its own, and moves it over `bookPath` only once the whole book has arrived and
 * `check` has passed it. So a download that fails, is cancelled or cannot be read leaves an earlier copy of the same
 * book as it was, as a file that another app sends does (see createFileOpener). Android Bloom Reader downloads into its
 * bl-downloads folder in the same way, but moves the file without a check.
 * Returns false when the download was paused, which leaves `bookPath` as it was.
 * @param check Throws unless the downloaded file, at the path that it is given, can be read.
 */
export async function downloadBookFile(
    url: string,
    bookPath: string,
    onProgress: (progress: DownloadProgress) => void,
    onTaskCreated: (task: Pick<DownloadTask, "cancel">) => void,
    check: (downloadedPath: string) => Promise<void>
): Promise<boolean> {
    const downloadPath = Path.join(
        Locations.DownloadsFolder,
        `${++downloadCount}.bloompub`
    );
    const downloadFile = new File(downloadPath);
    try {
        const task = File.createDownloadTask(url, downloadFile, { onProgress });
        let wasCancelled = false;
        // Expo's Android task (58.0.17) leaves downloadAsync unsettled when it sees the cancel between two reads, so the
        // cancel ends the wait here itself.
        const cancelled = new Promise<never>((_, reject) =>
            onTaskCreated({
                cancel: () => {
                    wasCancelled = true;
                    task.cancel();
                    reject(new Error("Cancelled"));
                },
            })
        );
        // Rejects when the server answers with an error status, the connection fails, or the download is cancelled.
        if (!(await Promise.race([task.downloadAsync(), cancelled])))
            return false;
        await check(downloadPath);
        // A cancel while the check ran comes after the download has settled, so only this stops the move.
        if (wasCancelled) throw new Error("Cancelled");
        // The two folders are on the same file system, so this renames the file in one step.
        await downloadFile.move(new File(bookPath), { overwrite: true });
        return true;
    } finally {
        // Not downloadFile.uri, which a move changes to bookPath.
        safeUnlink(downloadPath);
    }
}
