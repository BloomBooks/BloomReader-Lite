import AsyncStorage from "@react-native-async-storage/async-storage";
import type { DownloadDevice } from "bloom-reader-shared/backend/downloads";
import { fileIn } from "bloom-reader-shared/util/Path";
import { trackWithLocation } from "../analytics/analytics";
import { downloadBook } from "../analytics/events";
import { Locations } from "../constants/Locations";
import { ensureFolder } from "../util/FileUtil";
import { addFile } from "./addToCollection";
import { checkBookFile, checkShelfFile } from "./BookStorage";
import { createBookDownloader } from "./downloadBook";

const bookDownloader = createBookDownloader();

/** What createDownloadService needs, on a phone. */
export const downloadDevice: DownloadDevice = {
    pathFor: (fileName, extension) => {
        ensureFolder(Locations.BooksFolder);
        return fileIn(Locations.BooksFolder, `${fileName}${extension}`);
    },
    download: bookDownloader.download,
    findDownloads: bookDownloader.findDownloads,
    check: async (path, kind) => {
        if (kind === "shelf") await checkShelfFile(path);
        else await checkBookFile(path);
    },
    add: addFile,
    track: (meta, sourcePage) => trackWithLocation(...downloadBook(meta, sourcePage)),
    storage: AsyncStorage,
};
