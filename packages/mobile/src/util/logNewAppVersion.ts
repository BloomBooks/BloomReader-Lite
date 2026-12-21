import { appVersion } from "./appVersion";
import { writeToErrorLog } from "./ErrorLog";
import { oncePerAppVersion } from "./oncePerAppVersion";

/** Writes the app's version to the error log on its first start after an install or an update. */
export function logNewAppVersion(): Promise<void> {
    return oncePerAppVersion("bloomreader.errorLogAppVersion", async () =>
        writeToErrorLog(`Bloom Reader version ${appVersion()} started for the first time.`)
    ).catch((e) => console.warn("Could not log the app's version.", e));
}
