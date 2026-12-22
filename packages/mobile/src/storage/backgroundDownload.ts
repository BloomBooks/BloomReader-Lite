import { Directory, DownloadProgress, DownloadTask, File } from "expo-file-system";
import { background, config } from "react-native-blob-util";
import { Locations } from "../constants/Locations";
import { ensureFolder, safeUnlink } from "../util/FileUtil";
import { Path } from "../util/Path";

/*
 * SPIKE (BL-17544): downloads that Android's DownloadManager runs, through react-native-blob-util 1.2.0's
 * `config({path, background: {id}})`, so that a download goes on while the app is in the background or not running,
 * as in the existing Bloom Reader. See docs/spike-bg-downloads.md.
 *
 * Each download has an id, a folder `bl-downloads/<id>/` that receives the file (named after the book, because the
 * DownloadManager's notification shows that name), and a note `bl-downloads/<id>.json` that says which book it is and
 * which Bloom Library page asked for it, because a later start of the app has nothing else to go on.
 */

/** What a later start of the app needs to know about a download. */
type Note = { url: string; bookPath: string; sourcePage?: string };

/** A download that a later start of the app found, which `follow` watches to its end. */
export type ResumedDownload = Note & {
    follow: (
        onProgress: (progress: DownloadProgress) => void,
        onTaskCreated: (task: Pick<DownloadTask, "cancel">) => void
    ) => Promise<boolean>;
};

let downloadCount = 0;

const notePath = (id: string) => Path.join(Locations.DownloadsFolder, `${id}.json`);
const folderPath = (id: string) => Path.join(Locations.DownloadsFolder, id);
const fileName = (bookPath: string) => decodeURIComponent(bookPath.substring(bookPath.lastIndexOf("/") + 1));

/** react-native-blob-util takes a plain file path, where Expo gives a file:// URI. */
function nativePath(uri: string): string {
    return decodeURIComponent(uri.replace(/^file:\/\//, ""));
}

/** Downloads a book, as downloadBookFile does, but in the DownloadManager. */
export async function backgroundDownloadFile(
    url: string,
    bookPath: string,
    onProgress: (progress: DownloadProgress) => void,
    onTaskCreated: (task: Pick<DownloadTask, "cancel">) => void,
    sourcePage?: string
): Promise<boolean> {
    const id = `bl-${Date.now()}-${++downloadCount}`;
    ensureFolder(folderPath(id));
    const note: Note = { url, bookPath, sourcePage };
    new File(notePath(id)).write(JSON.stringify(note));
    const target = nativePath(Path.join(folderPath(id), fileName(bookPath)));
    const task = config({ path: target, background: { id } }).fetch("GET", url);
    return follow(id, task, bookPath, onProgress, onTaskCreated);
}

type BlobTask = ReturnType<ReturnType<typeof config>["fetch"]>;

async function follow(
    id: string,
    task: BlobTask,
    bookPath: string,
    onProgress: (progress: DownloadProgress) => void,
    onTaskCreated: (task: Pick<DownloadTask, "cancel">) => void
): Promise<boolean> {
    task.progress({ interval: 250 }, (received, total) =>
        onProgress({ bytesWritten: Number(received), totalBytes: Number(total) })
    );
    // cancel() of a background task forgets it: the DownloadManager removes the download, and the task rejects.
    onTaskCreated({ cancel: () => void task.cancel() });
    try {
        const response = await task;
        const downloaded = new File(`file://${response.path()}`);
        await downloaded.move(new File(bookPath), { overwrite: true });
        return true;
    } finally {
        safeUnlink(folderPath(id));
        safeUnlink(notePath(id));
    }
}

/**
 * The downloads that the DownloadManager still runs, or that ended while the app was not running, as the app finds
 * them when it starts. Everything else in the downloads folder is left from a download that will not end, so it goes.
 */
export async function resumeBackgroundDownloads(): Promise<ResumedDownload[]> {
    ensureFolder(Locations.DownloadsFolder);
    const resumed: ResumedDownload[] = [];
    const keep = new Set<string>();
    for (const task of await background.list()) {
        let note: Note | undefined;
        try {
            note = JSON.parse(new File(notePath(task.id)).textSync()) as Note;
        } catch {
            note = undefined;
        }
        if (!note) {
            console.warn(`[downloads] background download ${task.id} has no note; forgetting it.`);
            await background.forget(task.id);
            continue;
        }
        console.log(`[downloads] found background download ${task.id} (${task.state}) for ${note.bookPath}`);
        keep.add(task.id);
        keep.add(`${task.id}.json`);
        const { id } = task;
        const bookPath = note.bookPath;
        resumed.push({
            ...note,
            follow: (onProgress, onTaskCreated) =>
                follow(id, background.attach(id) as BlobTask, bookPath, onProgress, onTaskCreated),
        });
    }
    for (const entry of new Directory(Locations.DownloadsFolder).list()) {
        const name = entry.uri.replace(/\/$/, "").split("/").pop() ?? "";
        if (!keep.has(name)) safeUnlink(Path.join(Locations.DownloadsFolder, name));
    }
    return resumed;
}
