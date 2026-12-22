import {
    completeHandler,
    createDownloadTask,
    DownloadTask as BgTask,
    getExistingDownloadTasks,
} from "@kesha-antonov/react-native-background-downloader";
import { Directory, DownloadProgress, DownloadTask, File } from "expo-file-system";
import { Locations } from "../constants/Locations";
import { ensureFolder, safeUnlink } from "../util/FileUtil";
import { Path } from "../util/Path";
import type { ResumedDownload } from "./backgroundDownload";

/*
 * SPIKE 2 (BL-17544): the same device as backgroundDownload.ts, built on @kesha-antonov/react-native-background-downloader
 * 5.1.1 instead of react-native-blob-util, to compare the two. See docs/spike-bg-downloads.md.
 *
 * The library keeps a metadata object with each download, so no note file is needed. Each download is written to
 * `bl-downloads/<id>/<book's file name>` and moved over the book when it is done, as in backgroundDownload.ts.
 */

type Meta = { url: string; bookPath: string; sourcePage?: string };

let downloadCount = 0;

const folderPath = (id: string) => Path.join(Locations.DownloadsFolder, id);
const fileName = (bookPath: string) => decodeURIComponent(bookPath.substring(bookPath.lastIndexOf("/") + 1));
const nativePath = (uri: string) => decodeURIComponent(uri.replace(/^file:\/\//, ""));
const stagingPath = (id: string, bookPath: string) => nativePath(Path.join(folderPath(id), fileName(bookPath)));

/** Downloads a book, as downloadBookFile does, with the library's background downloader. */
export async function bgDownloaderDownloadFile(
    url: string,
    bookPath: string,
    onProgress: (progress: DownloadProgress) => void,
    onTaskCreated: (task: Pick<DownloadTask, "cancel">) => void,
    sourcePage?: string
): Promise<boolean> {
    const id = `bl-${Date.now()}-${++downloadCount}`;
    ensureFolder(folderPath(id));
    const metadata: Meta = { url, bookPath, sourcePage };
    const task = createDownloadTask({ id, url, destination: stagingPath(id, bookPath), metadata });
    const result = follow(task, bookPath, onProgress, onTaskCreated);
    task.start();
    return result;
}

/** Waits for a task to end, reporting its progress, then moves the file over the book. */
function follow(
    task: BgTask,
    bookPath: string,
    onProgress: (progress: DownloadProgress) => void,
    onTaskCreated: (task: Pick<DownloadTask, "cancel">) => void
): Promise<boolean> {
    const { id } = task;
    return new Promise<string>((resolve, reject) => {
        onTaskCreated({
            cancel: () => {
                void task.stop();
                reject(new Error("Cancelled"));
            },
        });
        if (task.state === "DONE") {
            resolve(stagingPath(id, bookPath));
            return;
        }
        task.progress(({ bytesDownloaded, bytesTotal }) => onProgress({ bytesWritten: bytesDownloaded, totalBytes: bytesTotal }))
            .done(({ location }) => resolve(location ?? stagingPath(id, bookPath)))
            .error(({ error, errorCode }) => reject(new Error(`${errorCode}: ${error}`)));
        // A download that a kill interrupted below Android 14 comes back paused.
        if (task.state === "PAUSED") void task.resume();
    })
        .then(async (location) => {
            await new File(`file://${location}`).move(new File(bookPath), { overwrite: true });
            return true;
        })
        .finally(() => {
            completeHandler(id);
            safeUnlink(folderPath(id));
        });
}

/** The downloads that went on while the app was not running, as backgroundDownload.ts's resumeBackgroundDownloads. */
export async function resumeBgDownloaderDownloads(): Promise<ResumedDownload[]> {
    ensureFolder(Locations.DownloadsFolder);
    const resumed: ResumedDownload[] = [];
    const keep = new Set<string>();
    for (const task of await getExistingDownloadTasks()) {
        const meta = task.metadata as Partial<Meta>;
        console.log(`[downloads] found background download ${task.id} (${task.state}) for ${meta.bookPath}`);
        if (!meta.url || !meta.bookPath) {
            void task.stop();
            continue;
        }
        keep.add(task.id);
        const note = meta as Meta;
        resumed.push({
            ...note,
            follow: (onProgress, onTaskCreated) => follow(task, note.bookPath, onProgress, onTaskCreated),
        });
    }
    for (const entry of new Directory(Locations.DownloadsFolder).list()) {
        const name = entry.uri.replace(/\/$/, "").split("/").pop() ?? "";
        if (!keep.has(name)) safeUnlink(Path.join(Locations.DownloadsFolder, name));
    }
    return resumed;
}
