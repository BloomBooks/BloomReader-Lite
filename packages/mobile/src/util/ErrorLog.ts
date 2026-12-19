import { File, Paths } from "expo-file-system";

/** The most characters that the error log keeps after it is trimmed, about 100 KB. */
const MAX_LOG_LENGTH = 100_000;
/**
 * The size, in bytes, past which the next write trims the log back to `MAX_LOG_LENGTH`. Between trims each entry is
 * appended, so that a write does not read and rewrite the whole file.
 */
const TRIM_AT_SIZE = 150_000;

/** The first line of each entry: `== <time as ISO 8601> ==`. */
const ENTRY_HEADER = /^== \d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z ==$/gm;

/** One entry of the log: a line with its time, the message, and a blank line. */
export function formatEntry(message: string, time: Date): string {
    return `== ${time.toISOString()} ==\n${message}\n\n`;
}

/**
 * The log with the entry added at its end, keeping the newest whole entries that fit in `maxLength` characters. An
 * entry that is longer by itself keeps only its first `maxLength` characters.
 */
export function appendEntry(log: string, entry: string, maxLength = MAX_LOG_LENGTH): string {
    const text = log + entry;
    if (text.length <= maxLength) return text;
    // The first entry that starts within the last maxLength characters.
    ENTRY_HEADER.lastIndex = text.length - maxLength;
    const kept = ENTRY_HEADER.exec(text);
    if (kept) return text.slice(kept.index);
    const newest = text.length - entry.length;
    return text.slice(newest, newest + maxLength);
}

let logFile: File | undefined;

/**
 * The file of the log of errors and important events, which the user can send to the Bloom team (see emailErrorLog).
 * It is in the app's own documents folder, where no other app can read it.
 */
export function errorLogFile(): File {
    if (!logFile) logFile = new File(Paths.document, "bloomreader-errors.log");
    return logFile;
}

/**
 * Writes the message to the error log. Writes are synchronous, so that an entry written just before the app crashes
 * is in the file, and two writes never interleave. It never throws, because the code that calls it is dealing with an
 * error.
 */
export function writeToErrorLog(message: string): void {
    try {
        const file = errorLogFile();
        const entry = formatEntry(message, new Date());
        if (!file.exists) file.writeSync(entry);
        else if (file.size + entry.length <= TRIM_AT_SIZE) file.writeSync(entry, { append: true });
        else file.writeSync(appendEntry(file.textSync(), entry));
    } catch (e) {
        console.warn("Could not write to the error log.", e);
    }
}

/** Writes the message to the error log, and to the console. */
export function logError(message: string): void {
    console.warn(message);
    writeToErrorLog(message);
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
