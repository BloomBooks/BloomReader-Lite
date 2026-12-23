import { createErrorLog } from "bloom-reader-shared/backend/errorLog";
import { Directory, File } from "expo-file-system";
import { appFolder } from "../constants/appFolder";

export { errorWithStack } from "bloom-reader-shared/backend/errorLog";

let logFile: File | undefined;

/**
 * The file of the log of errors and important events, which the user can send to the Bloom team (see emailErrorLog).
 * It is in the app's own folder, where no other app can read it.
 */
export function errorLogFile(): File {
    if (!logFile) {
        // On iOS nothing else may have made the folder yet.
        new Directory(appFolder).create({ intermediates: true, idempotent: true });
        logFile = new File(appFolder, "bloomreader-errors.log");
    }
    return logFile;
}

/** The app's error log (see createErrorLog). */
export const { writeToErrorLog, logError } = createErrorLog({
    size: () => (errorLogFile().exists ? errorLogFile().size : undefined),
    read: () => errorLogFile().textSync(),
    write: (text) => errorLogFile().writeSync(text),
    append: (text) => errorLogFile().writeSync(text, { append: true }),
});
