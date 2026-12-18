import { DownloadProgress, DownloadTask, File } from "expo-file-system";
import { Locations } from "../constants/Locations";
import { ensureFolder, safeUnlink } from "../util/FileUtil";
import { Path } from "../util/Path";

// Android Bloom Reader downloads into a folder of the same name before it copies a book to the books folder.
const DOWNLOAD_DIR = Path.join(Locations.CacheFolder, "bl-downloads");

let downloadCount = 0;

/**
 * Downloads a book into a file of its own, and copies it over `bookPath` only once the whole book has arrived. So a
 * download that fails or is cancelled leaves an earlier copy of the same book as it was.
 * Returns false when the download was paused, which leaves `bookPath` as it was.
 */
export async function downloadBookFile(
    url: string,
    bookPath: string,
    onProgress: (progress: DownloadProgress) => void,
    onTaskCreated: (task: DownloadTask) => void
): Promise<boolean> {
    ensureFolder(DOWNLOAD_DIR);
    const downloadPath = Path.join(
        DOWNLOAD_DIR,
        `${++downloadCount}-${Path.getFileName(bookPath)}`
    );
    try {
        const task = File.createDownloadTask(url, new File(downloadPath), {
            onProgress,
        });
        onTaskCreated(task);
        // Rejects when the server answers with an error status, or the connection fails.
        if (!(await task.downloadAsync())) return false;
        await new File(downloadPath).copy(new File(bookPath), {
            overwrite: true,
        });
        return true;
    } finally {
        safeUnlink(downloadPath);
    }
}
