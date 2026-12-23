import { createErrorLog } from "bloom-reader-shared/backend/errorLog";
import { File, Paths } from "expo-file-system";

export { errorWithStack } from "bloom-reader-shared/backend/errorLog";

let logFile: File | undefined;

/**
 * The file of the log of errors and important events, which the user can send to the Bloom team (see emailErrorLog).
 * It is in the app's own documents folder, where no other app can read it.
 */
export function errorLogFile(): File {
    if (!logFile) logFile = new File(Paths.document, "bloomreader-errors.log");
    return logFile;
}

/** The app's error log (see createErrorLog). */
export const { writeToErrorLog, logError } = createErrorLog({
    size: () => (errorLogFile().exists ? errorLogFile().size : undefined),
    read: () => errorLogFile().textSync(),
    write: (text) => errorLogFile().writeSync(text),
    append: (text) => errorLogFile().writeSync(text, { append: true }),
});
