import { File, Paths } from "expo-file-system";

/**
 * The most characters that the error log keeps, about 100 KB. When an entry would make it longer, the oldest entries
 * are dropped.
 */
export const MAX_LOG_LENGTH = 100_000;

/** The first line of each entry: `== <time as ISO 8601> ==`. */
const ENTRY_HEADER = /^== \d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z ==$/m;

/** One entry of the log: a line with its time, the message, and a blank line. */
export function formatEntry(message: string, time: Date): string {
    return `== ${time.toISOString()} ==\n${message}\n\n`;
}

/**
 * The log with the entry added at its end. While the log is longer than `maxLength`, its oldest entry is dropped. An
 * entry that is longer by itself keeps only its first `maxLength` characters.
 */
export function appendEntry(log: string, entry: string, maxLength = MAX_LOG_LENGTH): string {
    let text = log + entry;
    while (text.length > maxLength) {
        // Where the second entry starts. The search skips the first character, so it does not find the first entry.
        const next = text.slice(1).search(ENTRY_HEADER);
        if (next < 0) return text.slice(0, maxLength);
        text = text.slice(next + 1);
    }
    return text;
}

/** The file that holds the log, as far as the log uses it. */
export interface LogFile {
    /** The whole log, or "" when there is no file yet. */
    read(): string;
    write(text: string): void;
}

/**
 * A log of errors and important events, kept in a file so that the user can send it to the Bloom team (see
 * emailErrorLog). Each write reads and writes the file synchronously, so that an entry written just before the app
 * crashes is in the file, and two writes never interleave.
 */
export function createErrorLog(file: LogFile, now: () => Date = () => new Date()) {
    return {
        write(message: string): void {
            file.write(appendEntry(file.read(), formatEntry(message, now())));
        },
    };
}

let logFile: File | undefined;

/** The error log's file, in the app's own documents folder, where no other app can read it. */
export function errorLogFile(): File {
    if (!logFile) logFile = new File(Paths.document, "bloomreader-errors.log");
    return logFile;
}

const errorLog = createErrorLog({
    read: () => (errorLogFile().exists ? errorLogFile().textSync() : ""),
    write: (text) => errorLogFile().writeSync(text),
});

/** Writes the message to the error log, and to the console. */
export function logError(options: { logMessage: string }): void {
    console.warn(options.logMessage);
    writeToErrorLog(options.logMessage);
}

/** Writes the message to the error log. It never throws, because the code that calls it is dealing with an error. */
export function writeToErrorLog(message: string): void {
    try {
        errorLog.write(message);
    } catch (e) {
        console.warn("Could not write to the error log.", e);
    }
}

export function castUnknownErrorToString(err: unknown): string {
    if (err === null) return "null";
    else if (err === undefined) return "undefined";
    else return err.toString();
}

/** An error, or anything thrown, as text for the log: an Error's name, message and stack. */
export function errorWithStack(error: unknown): string {
    if (error instanceof Error) {
        const heading = `${error.name}: ${error.message}`;
        if (!error.stack) return heading;
        // V8 and Hermes start the stack with the heading; other engines give only the calls.
        return error.stack.startsWith(heading) ? error.stack : `${heading}\n${error.stack}`;
    }
    return castUnknownErrorToString(error);
}
