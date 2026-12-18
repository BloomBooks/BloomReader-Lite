import { DownloadProgress, DownloadTask, File } from "expo-file-system";
import { Locations } from "../constants/Locations";
import { ensureFolder, safeUnlink } from "../util/FileUtil";
import { Path } from "../util/Path";

let downloadCount = 0;
let downloadsInProgress = 0;

/**
 * Downloads a book into a file of its own, and moves it over `bookPath` only once the whole book has arrived. So a
 * download that fails or is cancelled leaves an earlier copy of the same book as it was. Android Bloom Reader does the
 * same with its bl-downloads folder.
 * Returns false when the download was paused, which leaves `bookPath` as it was.
 */
export async function downloadBookFile(
    url: string,
    bookPath: string,
    onProgress: (progress: DownloadProgress) => void,
    onTaskCreated: (task: DownloadTask) => void
): Promise<boolean> {
    // As on Android, the folder is emptied when no download is using it. This removes what a download left when the
    // app stopped in the middle of it.
    if (downloadsInProgress === 0) safeUnlink(Locations.DownloadsFolder);
    ensureFolder(Locations.DownloadsFolder);
    downloadsInProgress++;
    const downloadPath = Path.join(
        Locations.DownloadsFolder,
        `${++downloadCount}.bloompub`
    );
    const downloadFile = new File(downloadPath);
    try {
        const task = File.createDownloadTask(url, downloadFile, { onProgress });
        onTaskCreated(task);
        // Rejects when the server answers with an error status, or the connection fails.
        if (!(await task.downloadAsync())) return false;
        // The two folders are on the same file system, so this renames the file in one step.
        await downloadFile.move(new File(bookPath), { overwrite: true });
        return true;
    } finally {
        downloadsInProgress--;
        // Not downloadFile.uri, which a move changes to bookPath.
        safeUnlink(downloadPath);
    }
}
