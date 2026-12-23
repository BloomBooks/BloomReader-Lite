import type { ImportDevice } from "bloom-reader-shared/backend/openFiles";
import { unpackBundle } from "bloom-reader-shared/books/bundle";
import { fileIn, Path } from "bloom-reader-shared/util/Path";
import { File, FileMode } from "expo-file-system";
import { Locations } from "../constants/Locations";
import { logError } from "../util/ErrorLog";
import { fileDisplayName } from "../util/fileDisplayName";
import { ensureFolder, newCacheFolder, safeUnlink } from "../util/FileUtil";
import { addFileInTurn, asOneChange } from "./addToCollection";
import { bookInstanceIdOf, checkBookFile, checkShelfFile } from "./BookStorage";

/** What createFileOpener needs, on a phone. */
export const importDevice: ImportDevice = {
    nameOf: fileDisplayName,
    pickFile: async () => {
        const picked = await File.pickFileAsync();
        return picked.canceled ? undefined : picked.result.uri;
    },
    newFolder: () => newCacheFolder("import"),
    modifiedOf: (uri) => {
        try {
            return new File(uri).modificationTime ?? 0;
        } catch {
            return 0;
        }
    },
    inBooksFolder: (name) => {
        const path = fileIn(Locations.BooksFolder, name);
        const file = new File(path);
        return file.exists ? { path, modified: file.modificationTime ?? 0 } : undefined;
    },
    bookIdOf: (path, folder) => bookInstanceIdOf(path, Path.join(folder, "id/")),
    copy: (uri, toPath) => new File(uri).copy(new File(toPath)),
    unpackBundle: async (bundlePath, folder, onWhole) => {
        const bundle = new File(bundlePath).open(FileMode.ReadOnly);
        try {
            await unpackBundle(
                (length) => bundle.readBytes(length),
                (name) => {
                    const path = fileIn(folder, name);
                    const file = new File(path);
                    file.create({ overwrite: true });
                    const handle = file.open();
                    return {
                        write: (bytes) => handle.writeBytes(bytes),
                        close: () => handle.close(),
                        remove: () => safeUnlink(path),
                    };
                },
                onWhole
            );
        } finally {
            bundle.close();
        }
    },
    checkBook: (path, folder) => checkBookFile(path, Path.join(folder, "unzipped/")),
    checkShelf: checkShelfFile,
    moveToBooksFolder: async (path, name) => {
        ensureFolder(Locations.BooksFolder);
        const savedPath = fileIn(Locations.BooksFolder, name);
        // The two folders are on the same file system, so this renames the file in one step.
        await new File(path).move(new File(savedPath), { overwrite: true });
        return savedPath;
    },
    add: async (path) => (await addFileInTurn(path)).item,
    asOneChange,
    remove: safeUnlink,
    logError,
};
