import { errorWithStack } from "./ErrorLog";

type ErrorHandler = ((error: unknown, isFatal?: boolean) => void) & { writesErrorLog?: true };

/** React Native's global `ErrorUtils`, which every error that no code catches reaches. */
interface ErrorUtilsLike {
    getGlobalHandler(): ErrorHandler;
    setGlobalHandler(handler: ErrorHandler): void;
}

/**
 * Writes each JavaScript error that no code catches to the error log, then hands it to the handler that React Native
 * had. In a release build that handler makes a fatal error crash the app natively, and Google Play reports the crash
 * in its console, as it reports the existing Bloom Reader's crashes. A second call, as when Fast Refresh runs App.tsx
 * again, changes nothing.
 */
export function recordUncaughtErrors(errorUtils: ErrorUtilsLike, log: (message: string) => void): void {
    const report = errorUtils.getGlobalHandler();
    if (report.writesErrorLog) return;
    const handler: ErrorHandler = (error, isFatal) => {
        try {
            log(`Uncaught ${isFatal ? "fatal " : ""}error: ${errorWithStack(error)}`);
        } finally {
            report(error, isFatal);
        }
    };
    handler.writesErrorLog = true;
    errorUtils.setGlobalHandler(handler);
}
