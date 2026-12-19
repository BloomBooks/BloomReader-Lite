import { errorWithStack } from "./ErrorLog";

type ErrorHandler = (error: unknown, isFatal?: boolean) => void;

/** React Native's global `ErrorUtils`, which every error that no code catches reaches. */
export interface ErrorUtilsLike {
    getGlobalHandler(): ErrorHandler;
    setGlobalHandler(handler: ErrorHandler): void;
}

/**
 * Writes each JavaScript error that no code catches to the error log, then hands it to the handler that React Native
 * had. In a release build that handler makes a fatal error crash the app natively, and Google Play reports the crash
 * in its console, as it reports the existing Bloom Reader's crashes.
 */
export function recordUncaughtErrors(errorUtils: ErrorUtilsLike, log: (message: string) => void): void {
    const report = errorUtils.getGlobalHandler();
    errorUtils.setGlobalHandler((error, isFatal) => {
        log(`Uncaught ${isFatal ? "fatal " : ""}error: ${errorWithStack(error)}`);
        report(error, isFatal);
    });
}
